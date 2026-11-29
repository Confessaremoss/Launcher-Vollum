-- VELLUM · key grátis presa ao HWID, ban de HWID, tokens pelo admin, gestão de admins, auditoria e
-- emissão de key grátis pelo bot do Discord. Só acrescenta; nada é apagado.
--
-- "HWID" aqui = chave de dispositivo do Launcher (devices.public_key; no TPM quando o PC tem). É a
-- mesma em qualquer conta do mesmo usuário do Windows naquele PC. Não é um ID de placa-mãe (que é
-- fácil de falsificar); formatar o Windows ou trocar de usuário do Windows gera outra.

-- ---------------------------------------------------------------- key grátis (Discord)
alter table public.licenses add column discord_user_id text check (discord_user_id ~ '^[0-9]{17,20}$');
create unique index licenses_discord_user_key on public.licenses (discord_user_id) where discord_user_id is not null;

-- Planos que o admin pode gerar como key (inclui o FREE, que libera os tokens grátis).
create function private.assert_key_plan(p_product text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.products p where p.id = p_product and p.kind = 'plan') then
    raise exception 'plano inválido' using errcode = '22023';
  end if;
end
$$;
revoke all on function private.assert_key_plan(text) from public, anon, authenticated;

create or replace function public.admin_create_keys(p_product text, p_days int, p_count int, p_note text default null, p_user uuid default null)
returns setof text language plpgsql security definer set search_path = '' as $$
declare
  k text;
begin
  perform private.require_admin();
  perform private.assert_key_plan(p_product);
  if p_count not between 1 and 50 then raise exception 'quantidade inválida' using errcode = '22023'; end if;
  if p_days is not null and p_days not between 1 and 3650 then raise exception 'dias inválidos' using errcode = '22023'; end if;
  if p_user is not null and not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'usuário não existe' using errcode = '22023';
  end if;
  for i in 1..p_count loop
    k := private.new_key();
    insert into public.licenses (key_hash, key_hint, product_id, duration_days, status, user_id, note, created_by, decided_at)
    values (private.hash_key(k), right(k, 4), p_product, p_days, 'available', p_user,
            nullif(left(trim(coalesce(p_note, '')), 200), ''), auth.uid(), now());
    return next k;
  end loop;
end
$$;

-- Bot do Discord (chave secreta): 1 key grátis por conta do Discord, para sempre; teto global por hora.
-- status: ok (+ key, mostrada uma vez) | exists (+ created_at) | rate_limited | invalid.
create function public.discord_issue_free_key(p_discord_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  k text;
  prev timestamptz;
begin
  if p_discord_id is null or p_discord_id !~ '^[0-9]{17,20}$' then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform pg_advisory_xact_lock(hashtext('discord_free_key'));
  select created_at into prev from public.licenses where discord_user_id = p_discord_id;
  if found then
    return jsonb_build_object('status', 'exists', 'created_at', prev);
  end if;
  if (select count(*) from public.licenses where discord_user_id is not null and created_at > now() - interval '1 hour') >= 120 then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  k := private.new_key();
  insert into public.licenses (key_hash, key_hint, product_id, duration_days, status, note, decided_at, discord_user_id)
  values (private.hash_key(k), right(k, 4), 'free', null, 'available', 'key grátis (Discord)', now(), p_discord_id);
  return jsonb_build_object('status', 'ok', 'key', k);
end
$$;
revoke all on function public.discord_issue_free_key(text) from public, anon, authenticated;
grant execute on function public.discord_issue_free_key(text) to service_role;

-- ---------------------------------------------------------------- ban de HWID
create table public.device_bans (
  public_key text primary key,
  reason text check (char_length(reason) <= 200),
  banned_at timestamptz not null default now(),
  banned_by uuid references auth.users (id) on delete set null
);
alter table public.device_bans enable row level security;
revoke all on public.device_bans from anon, authenticated;

create function private.device_banned(p_public_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.device_bans b where b.public_key = p_public_key)
$$;
revoke all on function private.device_banned(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- ativação: key presa ao HWID
-- Igual à anterior, mais: HWID banido não ativa; key no mesmo HWID (outra linha de device, ex.: após
-- reconectar) é religada a ele; key grátis: uma por HWID (em qualquer conta) e uma por conta.
-- Retorno a mais: 'free_used' (este PC ou esta conta já usou uma key grátis) e 'device_banned'.
create or replace function public.launcher_activate_license(p_user uuid, p_device uuid, p_license uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  l public.licenses;
  pk text;
  bound_pk text;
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
  if l.product_id = 'free' then
    perform pg_advisory_xact_lock(hashtext('free_key:' || pk));
    if exists (select 1 from public.licenses x join public.devices d on d.id = x.device_id
                where x.product_id = 'free' and x.id <> l.id and x.activated_at is not null and d.public_key = pk)
       or exists (select 1 from public.licenses x
                   where x.product_id = 'free' and x.id <> l.id and x.user_id = p_user and x.activated_at is not null) then
      return 'free_used';
    end if;
  end if;
  update public.licenses
     set device_id = p_device,
         activated_at = coalesce(activated_at, now()),
         expires_at = case when activated_at is null and duration_days is not null
                           then now() + make_interval(days => duration_days) else expires_at end
   where id = p_license;
  return 'ok';
end
$$;

-- ---------------------------------------------------------------- admin: HWIDs, ban de HWID
create function public.admin_list_hwids(p_user uuid)
returns table (id uuid, name text, fingerprint text, tpm_backed boolean, created_at timestamptz, last_seen_at timestamptz,
               revoked_at timestamptz, banned boolean, ban_reason text, accounts int, licenses int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select d.id, d.name, upper(left(encode(sha256(convert_to(d.public_key, 'UTF8')), 'hex'), 16)), d.tpm_backed,
           d.created_at, d.last_seen_at, d.revoked_at,
           b.public_key is not null, b.reason,
           (select count(distinct x.user_id)::int from public.devices x where x.public_key = d.public_key),
           (select count(*)::int from public.licenses l where l.device_id = d.id)
      from public.devices d
      left join public.device_bans b on b.public_key = d.public_key
     where d.user_id = p_user
     order by d.created_at desc;
end
$$;

-- Bane o HWID (todas as contas que usam esse PC): derruba os dispositivos e as sessões dele.
create function public.admin_ban_hwid(p_device uuid, p_reason text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  pk text;
begin
  perform private.require_admin();
  select public_key into pk from public.devices where id = p_device;
  if pk is null then return false; end if;
  if exists (select 1 from public.devices d join private.admins a on a.user_id = d.user_id where d.public_key = pk and a.user_id = auth.uid()) then
    raise exception 'não dá para banir o próprio PC' using errcode = '22023';
  end if;
  insert into public.device_bans (public_key, reason, banned_by)
  values (pk, nullif(left(trim(coalesce(p_reason, '')), 200), ''), auth.uid())
  on conflict (public_key) do update set reason = excluded.reason, banned_at = now(), banned_by = excluded.banned_by;
  update public.devices set revoked_at = now() where public_key = pk and revoked_at is null; -- trigger revoga as sessões
  insert into public.audit_log (actor, action, target_table, target_id, data)
  values (auth.uid(), 'device_bans.ban', 'device_bans', p_device::text, jsonb_build_object('reason', p_reason));
  return true;
end
$$;

create function public.admin_unban_hwid(p_device uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  pk text;
  n int;
begin
  perform private.require_admin();
  select public_key into pk from public.devices where id = p_device;
  if pk is null then return false; end if;
  delete from public.device_bans where public_key = pk;
  get diagnostics n = row_count;
  insert into public.audit_log (actor, action, target_table, target_id, data)
  values (auth.uid(), 'device_bans.unban', 'device_bans', p_device::text, '{}'::jsonb);
  return n = 1;
end
$$;

-- ---------------------------------------------------------------- admin: tokens
create function public.admin_user_tokens(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'balance', (select balance from public.token_wallets where user_id = p_user),
    'period_start', (select period_start from public.token_wallets where user_id = p_user),
    'ledger', coalesce((select jsonb_agg(x) from (
      select action, cost, balance_after, created_at from public.token_ledger where user_id = p_user order by id desc limit 20) x), '[]'::jsonb)
  );
end
$$;

-- Define o saldo do ciclo atual. Fica no extrato (ação admin_set) e na auditoria.
create function public.admin_set_tokens(p_user uuid, p_balance int, p_reason text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_balance not between 0 and 1000000 then raise exception 'saldo inválido' using errcode = '22023'; end if;
  if not exists (select 1 from auth.users u where u.id = p_user) then return false; end if;
  insert into public.token_wallets (user_id, balance) values (p_user, p_balance)
  on conflict (user_id) do update set balance = excluded.balance, updated_at = now();
  insert into public.token_ledger (user_id, action, cost, balance_after) values (p_user, 'admin_set', 0, p_balance);
  insert into public.audit_log (actor, action, target_table, target_id, data)
  values (auth.uid(), 'token_wallets.admin_set', 'token_wallets', p_user::text,
          jsonb_build_object('balance', p_balance, 'reason', nullif(left(trim(coalesce(p_reason, '')), 200), '')));
  return true;
end
$$;

-- ---------------------------------------------------------------- admin: gestão de admins
-- Promove por e-mail (a conta precisa existir e ter 2FA para usar o painel). Nunca remove a si mesmo
-- nem o último admin.
create function public.admin_grant(p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
begin
  perform private.require_admin();
  select u.id into uid from auth.users u where lower(u.email) = lower(trim(p_email));
  if uid is null then return 'not_found'; end if;
  if not private.not_banned(uid) then return 'banned'; end if;
  insert into private.admins (user_id) values (uid) on conflict do nothing;
  insert into public.audit_log (actor, action, target_table, target_id, data)
  values (auth.uid(), 'admins.grant', 'admins', uid::text, '{}'::jsonb);
  return 'ok';
end
$$;

create function public.admin_revoke(p_user uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_user = auth.uid() then return 'self'; end if;
  perform pg_advisory_xact_lock(hashtext('admins'));
  if (select count(*) from private.admins) <= 1 then return 'last'; end if;
  delete from private.admins where user_id = p_user;
  insert into public.audit_log (actor, action, target_table, target_id, data)
  values (auth.uid(), 'admins.revoke', 'admins', p_user::text, '{}'::jsonb);
  return 'ok';
end
$$;

-- ---------------------------------------------------------------- admin: auditoria
create function public.admin_audit(p_limit int default 100)
returns table (at timestamptz, actor_email text, action text, target_table text, target_id text, data jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select a.at, u.email::text, a.action, a.target_table, a.target_id, a.data
      from public.audit_log a
      left join auth.users u on u.id = a.actor
     where a.action not like 'launcher_%'
     order by a.id desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.admin_list_hwids(uuid)', 'public.admin_ban_hwid(uuid, text)', 'public.admin_unban_hwid(uuid)',
    'public.admin_user_tokens(uuid)', 'public.admin_set_tokens(uuid, int, text)',
    'public.admin_grant(text)', 'public.admin_revoke(uuid)', 'public.admin_audit(int)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;
