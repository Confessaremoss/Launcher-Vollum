-- VELLUM · keys avançadas e tokens do admin. Só acrescenta; nada é apagado.
--
-- Key de uso único (padrão, igual a antes) ou de vários usos (N contas ou ilimitada): a key de vários
-- usos é um "molde" sem dono; cada resgate cria uma licença filha para quem resgatou (parent_id).
-- Tokens por key: 'plan' (regra do plano), 'unlimited' (∞ enquanto a licença estiver ativa no PC) ou
-- 'amount' (soma N tokens ao saldo na primeira ativação). Estados: ativa, bloqueada (status 'blocked',
-- reversível), revogada, vencida (prazo da licença ou prazo para resgatar). Tokens do admin: setar,
-- somar, zerar, ilimitado e voltar a contar.

-- ---------------------------------------------------------------- licenses: novos campos
alter table public.licenses drop constraint licenses_status_check;
alter table public.licenses add constraint licenses_status_check
  check (status in ('pending', 'available', 'rejected', 'revoked', 'blocked'));
alter table public.licenses
  add column max_uses int not null default 1 check (max_uses between 0 and 100000), -- 0 = ilimitado
  add column uses int not null default 0 check (uses >= 0),
  add column parent_id uuid references public.licenses (id) on delete set null,
  add column tokens_mode text not null default 'plan' check (tokens_mode in ('plan', 'unlimited', 'amount')),
  add column tokens_amount int check (tokens_amount between 1 and 1000000),
  add column redeem_by timestamptz,
  add constraint licenses_tokens_amount_mode check ((tokens_mode = 'amount') = (tokens_amount is not null)),
  add constraint licenses_template_unowned check (max_uses = 1 or user_id is null);
create index licenses_parent_idx on public.licenses (parent_id);
create unique index licenses_parent_user_key on public.licenses (parent_id, user_id) where parent_id is not null;

alter table public.token_wallets add column unlimited boolean not null default false;

-- ---------------------------------------------------------------- resgate (site e Launcher)
-- ok | invalid | expired (passou do prazo para resgatar) | used_up (vários usos esgotados) | already
-- (esta conta já resgatou esta key de vários usos) | banned.
create function private.redeem_key(p_user uuid, p_hash text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  l public.licenses;
begin
  if not private.not_banned(p_user) then return 'banned'; end if;
  select * into l from public.licenses where key_hash = p_hash for update;
  if not found or l.status <> 'available' then return 'invalid'; end if;
  if l.redeem_by is not null and l.redeem_by <= now() then return 'expired'; end if;
  if l.max_uses = 1 then
    if l.user_id is not null then return 'invalid'; end if;
    update public.licenses set user_id = p_user, uses = 1 where id = l.id;
    return 'ok';
  end if;
  if exists (select 1 from public.licenses x where x.parent_id = l.id and x.user_id = p_user) then return 'already'; end if;
  if l.max_uses > 0 and l.uses >= l.max_uses then return 'used_up'; end if;
  insert into public.licenses (key_hint, product_id, duration_days, status, user_id, note, created_by, decided_at,
                               parent_id, tokens_mode, tokens_amount)
  values (l.key_hint, l.product_id, l.duration_days, 'available', p_user, l.note, l.created_by, now(),
          l.id, l.tokens_mode, l.tokens_amount);
  update public.licenses set uses = uses + 1 where id = l.id;
  return 'ok';
end
$$;
revoke all on function private.redeem_key(uuid, text) from public, anon, authenticated;

create or replace function public.license_redeem(p_key text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not private.mfa_ok() then raise exception 'acesso negado' using errcode = '42501'; end if;
  return private.redeem_key(uid, private.hash_key(p_key));
end
$$;

-- Launcher (chave secreta): recebe o hash da key já normalizada.
create function public.launcher_redeem_key(p_user uuid, p_hash text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;
  return private.redeem_key(p_user, p_hash);
end
$$;
revoke all on function public.launcher_redeem_key(uuid, text) from public, anon, authenticated;
grant execute on function public.launcher_redeem_key(uuid, text) to service_role;

-- ---------------------------------------------------------------- ativação
-- Igual à anterior, mais: key de vários usos vale uma vez por PC (contas diferentes no mesmo PC não
-- somam de novo: 'used_on_pc'); a regra "uma key grátis por PC e por conta" vale para a key grátis
-- comum (tokens do plano), não para lotes de tokens que o admin entrega; tokens 'amount' entram no
-- saldo na primeira ativação.
create or replace function public.launcher_activate_license(p_user uuid, p_device uuid, p_license uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  l public.licenses;
  pk text;
  bound_pk text;
  b int;
begin
  if not private.not_banned(p_user) then return 'banned'; end if;
  select d.public_key into pk from public.devices d where d.id = p_device and d.user_id = p_user and d.revoked_at is null;
  if pk is null then return 'not_found'; end if;
  if private.device_banned(pk) then return 'device_banned'; end if;
  select * into l from public.licenses
   where id = p_license and user_id = p_user and status = 'available' for update;
  if not found then return 'not_found'; end if;
  if l.device_id is not null then
    if l.device_id = p_device then return 'ok'; end if;
    select d.public_key into bound_pk from public.devices d where d.id = l.device_id;
    if bound_pk is distinct from pk then return 'other_device'; end if;
    update public.licenses set device_id = p_device where id = p_license; -- mesmo HWID, linha nova
    return 'ok';
  end if;
  if l.expires_at is not null and l.expires_at <= now() then return 'expired'; end if;
  if l.parent_id is not null then
    perform pg_advisory_xact_lock(hashtext('key_pc:' || l.parent_id::text || ':' || pk));
    if exists (select 1 from public.licenses x join public.devices d on d.id = x.device_id
                where x.parent_id = l.parent_id and x.id <> l.id and d.public_key = pk) then
      return 'used_on_pc';
    end if;
  end if;
  if l.product_id = 'free' and l.tokens_mode = 'plan' then
    perform pg_advisory_xact_lock(hashtext('free_key:' || pk));
    if exists (select 1 from public.licenses x join public.devices d on d.id = x.device_id
                where x.product_id = 'free' and x.tokens_mode = 'plan' and x.id <> l.id and x.activated_at is not null and d.public_key = pk)
       or exists (select 1 from public.licenses x
                   where x.product_id = 'free' and x.tokens_mode = 'plan' and x.id <> l.id and x.user_id = p_user and x.activated_at is not null) then
      return 'free_used';
    end if;
  end if;
  update public.licenses
     set device_id = p_device,
         activated_at = coalesce(activated_at, now()),
         expires_at = case when activated_at is null and duration_days is not null
                           then now() + make_interval(days => duration_days) else expires_at end
   where id = p_license;
  if l.activated_at is null and l.tokens_mode = 'amount' then
    insert into public.token_wallets (user_id, balance) values (p_user, l.tokens_amount)
    on conflict (user_id) do update set balance = least(1000000, public.token_wallets.balance + excluded.balance), updated_at = now()
    returning balance into b;
    insert into public.token_ledger (user_id, action, cost, balance_after) values (p_user, 'key_grant', 0, b);
  end if;
  return 'ok';
end
$$;

-- ---------------------------------------------------------------- débito
-- Igual à v2 anterior, mais: carteira ilimitada (definida pelo admin) não debita; a renovação do ciclo
-- nunca baixa o saldo (tokens extras do admin/key sobrevivem à virada do ciclo).
create or replace function public.launcher_spend_tokens_v2(p_user uuid, p_action text, p_cost int, p_allowance int, p_period_days int, p_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b int;
  unl boolean;
  prev record;
begin
  if p_cost < 0 or p_allowance < 0 or p_period_days < 1 then
    raise exception 'parametros invalidos' using errcode = '22023';
  end if;
  insert into public.token_wallets (user_id, balance) values (p_user, p_allowance) on conflict (user_id) do nothing;
  select balance, unlimited into b, unl from public.token_wallets where user_id = p_user for update;
  if unl then
    return jsonb_build_object('status', 'ok', 'balance', b, 'unlimited', true);
  end if;
  if p_key is not null then
    select action, cost, balance_after into prev from public.token_ledger where user_id = p_user and idempotency_key = p_key;
    if found then
      if prev.action <> p_action then
        return jsonb_build_object('status', 'conflict');
      end if;
      return jsonb_build_object('status', 'replay', 'balance', b);
    end if;
  end if;
  update public.token_wallets set balance = greatest(balance, p_allowance), period_start = now(), updated_at = now()
    where user_id = p_user and period_start <= now() - make_interval(days => p_period_days)
    returning balance into b;
  if b is null then
    select balance into b from public.token_wallets where user_id = p_user;
  end if;
  if b < p_cost then
    return jsonb_build_object('status', 'insufficient', 'balance', b);
  end if;
  if p_cost = 0 then
    return jsonb_build_object('status', 'ok', 'balance', b);
  end if;
  update public.token_wallets set balance = balance - p_cost, updated_at = now() where user_id = p_user returning balance into b;
  insert into public.token_ledger (user_id, action, cost, balance_after, idempotency_key) values (p_user, p_action, p_cost, b, p_key);
  return jsonb_build_object('status', 'ok', 'balance', b);
end
$$;

-- ---------------------------------------------------------------- admin: tokens
create or replace function public.admin_user_tokens(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'balance', (select balance from public.token_wallets where user_id = p_user),
    'unlimited', coalesce((select unlimited from public.token_wallets where user_id = p_user), false),
    'period_start', (select period_start from public.token_wallets where user_id = p_user),
    'ledger', coalesce((select jsonb_agg(x) from (
      select action, cost, balance_after, created_at from public.token_ledger where user_id = p_user order by id desc limit 20) x), '[]'::jsonb)
  );
end
$$;

-- set (saldo exato) | add (soma) | zero | unlimited (∞, sem contar) | limited (volta a contar).
create function public.admin_adjust_tokens(p_user uuid, p_mode text, p_amount int default null, p_reason text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  b int;
begin
  perform private.require_admin();
  if p_mode is null or p_mode not in ('set', 'add', 'zero', 'unlimited', 'limited') then
    raise exception 'modo inválido' using errcode = '22023';
  end if;
  if p_mode in ('set', 'add') and (p_amount is null or p_amount not between 0 and 1000000) then
    raise exception 'quantidade inválida' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user) then return false; end if;
  insert into public.token_wallets (user_id, balance) values (p_user, 100) on conflict (user_id) do nothing;
  update public.token_wallets
     set balance = case p_mode when 'set' then p_amount when 'add' then least(1000000, balance + p_amount)
                               when 'zero' then 0 else balance end,
         unlimited = case p_mode when 'unlimited' then true when 'limited' then false else unlimited end,
         updated_at = now()
   where user_id = p_user
  returning balance into b;
  insert into public.token_ledger (user_id, action, cost, balance_after) values (p_user, 'admin_' || p_mode, 0, b);
  insert into public.audit_log (actor, action, target_table, target_id, data)
  values (auth.uid(), 'token_wallets.admin_' || p_mode, 'token_wallets', p_user::text,
          jsonb_build_object('amount', p_amount, 'balance', b, 'reason', nullif(left(trim(coalesce(p_reason, '')), 200), '')));
  return true;
end
$$;

-- ---------------------------------------------------------------- admin: keys
create function private.assert_key_tokens(p_mode text, p_amount int)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_mode is null or p_mode not in ('plan', 'unlimited', 'amount') then
    raise exception 'modo de tokens inválido' using errcode = '22023';
  end if;
  if (p_mode = 'amount') <> (p_amount is not null) or (p_amount is not null and p_amount not between 1 and 1000000) then
    raise exception 'quantidade de tokens inválida' using errcode = '22023';
  end if;
end
$$;
revoke all on function private.assert_key_tokens(text, int) from public, anon, authenticated;

-- p_max_uses: 1 = uso único (pode já ter dono), N = N contas, 0 = ilimitada (vários usos nunca têm dono).
create function public.admin_create_keys_v2(p_product text, p_days int, p_count int, p_note text, p_user uuid,
                                            p_max_uses int, p_tokens_mode text, p_tokens_amount int, p_redeem_by timestamptz)
returns setof text language plpgsql security definer set search_path = '' as $$
declare
  k text;
begin
  perform private.require_admin();
  perform private.assert_key_plan(p_product);
  perform private.assert_key_tokens(p_tokens_mode, p_tokens_amount);
  if p_count is null or p_count not between 1 and 50 then raise exception 'quantidade inválida' using errcode = '22023'; end if;
  if p_days is not null and p_days not between 1 and 3650 then raise exception 'dias inválidos' using errcode = '22023'; end if;
  if p_max_uses is null or p_max_uses not between 0 and 100000 then raise exception 'usos inválidos' using errcode = '22023'; end if;
  if p_max_uses <> 1 and p_user is not null then raise exception 'key de vários usos não tem dono' using errcode = '22023'; end if;
  if p_redeem_by is not null and p_redeem_by <= now() then raise exception 'prazo no passado' using errcode = '22023'; end if;
  if p_user is not null and not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'usuário não existe' using errcode = '22023';
  end if;
  for i in 1..p_count loop
    k := private.new_key();
    insert into public.licenses (key_hash, key_hint, product_id, duration_days, status, user_id, note, created_by, decided_at,
                                 max_uses, tokens_mode, tokens_amount, redeem_by)
    values (private.hash_key(k), right(k, 4), p_product, p_days, 'available', p_user,
            nullif(left(trim(coalesce(p_note, '')), 200), ''), auth.uid(), now(),
            p_max_uses, p_tokens_mode, p_tokens_amount, p_redeem_by);
    return next k;
  end loop;
  insert into public.audit_log (actor, action, target_table, target_id, data)
  values (auth.uid(), 'licenses.create_keys', 'licenses', coalesce(p_user::text, ''),
          jsonb_build_object('plan', p_product, 'count', p_count, 'days', p_days, 'max_uses', p_max_uses,
                             'tokens_mode', p_tokens_mode, 'tokens_amount', p_tokens_amount, 'redeem_by', p_redeem_by));
end
$$;

-- Bloqueia (reversível) ou desbloqueia. Bloqueada não resgata, não ativa e não conta para o plano.
create function public.admin_block_license(p_id uuid, p_blocked boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  perform private.require_admin();
  update public.licenses set status = case when p_blocked then 'blocked' else 'available' end
   where id = p_id and status = case when p_blocked then 'available' else 'blocked' end;
  get diagnostics n = row_count;
  if n = 1 then
    insert into public.audit_log (actor, action, target_table, target_id, data)
    values (auth.uid(), case when p_blocked then 'licenses.block' else 'licenses.unblock' end, 'licenses', p_id::text, '{}'::jsonb);
  end if;
  return n = 1;
end
$$;

-- Tokens da key (só antes da primeira ativação; na key de vários usos vale para os próximos resgates)
-- e limite de usos (só key de vários usos; nunca abaixo dos usos já feitos).
create function public.admin_update_key(p_id uuid, p_tokens_mode text, p_tokens_amount int, p_max_uses int default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  l public.licenses;
begin
  perform private.require_admin();
  perform private.assert_key_tokens(p_tokens_mode, p_tokens_amount);
  select * into l from public.licenses where id = p_id for update;
  if not found or l.status not in ('available', 'blocked') then return false; end if;
  if l.activated_at is not null and (p_tokens_mode is distinct from l.tokens_mode or p_tokens_amount is distinct from l.tokens_amount) then
    raise exception 'key já ativada: ajuste os tokens do usuário' using errcode = '22023';
  end if;
  if p_max_uses is not null then
    if l.max_uses = 1 or p_max_uses = 1 or p_max_uses not between 0 and 100000 or (p_max_uses > 0 and p_max_uses < l.uses) then
      raise exception 'usos inválidos' using errcode = '22023';
    end if;
  end if;
  update public.licenses set tokens_mode = p_tokens_mode, tokens_amount = p_tokens_amount,
                             max_uses = coalesce(p_max_uses, max_uses)
   where id = p_id;
  insert into public.audit_log (actor, action, target_table, target_id, data)
  values (auth.uid(), 'licenses.update_key', 'licenses', p_id::text,
          jsonb_build_object('tokens_mode', p_tokens_mode, 'tokens_amount', p_tokens_amount, 'max_uses', p_max_uses));
  return true;
end
$$;

-- Lista com o estado calculado: active | blocked | revoked | expired | pending | rejected.
create function public.admin_list_licenses_v2(p_state text default null, p_user uuid default null)
returns table (id uuid, key_hint text, product_id text, duration_days int, status text, state text, user_id uuid, email text,
               device_id uuid, device_name text, note text, created_at timestamptz, activated_at timestamptz,
               expires_at timestamptz, max_uses int, uses int, parent_id uuid, tokens_mode text, tokens_amount int,
               redeem_by timestamptz, discord boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select * from (
      select l.id, l.key_hint, l.product_id, l.duration_days, l.status,
             case when l.status in ('blocked', 'revoked', 'pending', 'rejected') then l.status
                  when (l.expires_at is not null and l.expires_at <= now())
                    or (l.activated_at is null and l.redeem_by is not null and l.redeem_by <= now()) then 'expired'
                  else 'active' end as state,
             l.user_id, u.email::text, l.device_id, d.name, l.note, l.created_at, l.activated_at, l.expires_at,
             l.max_uses, l.uses, l.parent_id, l.tokens_mode, l.tokens_amount, l.redeem_by, l.discord_user_id is not null
        from public.licenses l
        left join auth.users u on u.id = l.user_id
        left join public.devices d on d.id = l.device_id
       where (p_user is null or l.user_id = p_user)
    ) x
     where p_state is null or x.state = p_state
     order by (x.state = 'pending') desc, x.created_at desc
     limit 300;
end
$$;

revoke all on function public.admin_adjust_tokens(uuid, text, int, text), public.admin_create_keys_v2(text, int, int, text, uuid, int, text, int, timestamptz),
  public.admin_block_license(uuid, boolean), public.admin_update_key(uuid, text, int, int), public.admin_list_licenses_v2(text, uuid)
  from public, anon;
grant execute on function public.admin_adjust_tokens(uuid, text, int, text), public.admin_create_keys_v2(text, int, int, text, uuid, int, text, int, timestamptz),
  public.admin_block_license(uuid, boolean), public.admin_update_key(uuid, text, int, int), public.admin_list_licenses_v2(text, uuid)
  to authenticated;
