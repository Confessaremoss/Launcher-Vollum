-- VELLUM · área administrativa e licenças presas ao PC (HWID)
--
-- Licença = um plano por um tempo (ou vitalício) que vale num PC só. O "HWID" é o dispositivo do
-- Launcher (chave do TPM). Duas origens:
--   · key gerada pelo admin (VLM-XXXX-XXXX-XXXX-XXXX): o cliente resgata no site e fica dono;
--   · pedido do cliente no site: fica 'pending' até o admin aprovar.
-- A licença só passa a contar quando o cliente ativa no Launcher; aí fica presa àquele PC
-- e o prazo começa a correr. O admin pode soltar o PC (reset de HWID), trocar o plano, estender e revogar.
-- O admin precisa de 2FA (sessão aal2) para qualquer ação.

-- ---------------------------------------------------------------- admins e banimento
create table private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
     and exists (select 1 from private.admins a where a.user_id = auth.uid())
$$;
revoke all on function private.is_admin() from public, anon, authenticated;

create function private.require_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'acesso negado' using errcode = '42501';
  end if;
end
$$;
revoke all on function private.require_admin() from public, anon, authenticated;

-- Para o site decidir se mostra o painel: 'none' (não é admin), 'needs_mfa' (é admin sem aal2) ou 'ok'.
create function public.admin_status()
returns text language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from private.admins a where a.user_id = auth.uid()) then 'none'
    when coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then 'needs_mfa'
    else 'ok'
  end
$$;
revoke all on function public.admin_status() from public, anon;
grant execute on function public.admin_status() to authenticated;

alter table public.profiles add column banned_at timestamptz, add column ban_reason text check (char_length(ban_reason) <= 200);

create trigger audit_profiles
  after update on public.profiles
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------- licenças
create table public.licenses (
  id uuid primary key default gen_random_uuid(),
  key_hash text unique check (key_hash ~ '^[0-9a-f]{64}$'),
  key_hint text check (key_hint ~ '^[A-Z2-9]{4}$'),
  product_id text not null references public.products (id),
  duration_days int check (duration_days between 1 and 3650),
  status text not null check (status in ('pending', 'available', 'rejected', 'revoked')),
  user_id uuid references auth.users (id) on delete cascade,
  device_id uuid references public.devices (id) on delete set null,
  note text check (char_length(note) <= 200),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  activated_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  check (key_hash is not null or user_id is not null),
  check (device_id is null or activated_at is not null)
);
create index licenses_user_id_idx on public.licenses (user_id);
create index licenses_device_id_idx on public.licenses (device_id);
create index licenses_status_idx on public.licenses (status, created_at desc);

alter table public.licenses enable row level security;
revoke all on public.licenses from anon, authenticated;
grant select on public.licenses to authenticated;
create policy licenses_select_own on public.licenses
  for select to authenticated using (user_id = (select auth.uid()));
create policy licenses_require_mfa on public.licenses
  as restrictive for all to authenticated
  using ((select private.mfa_ok())) with check ((select private.mfa_ok()));

create trigger audit_licenses
  after insert or update or delete on public.licenses
  for each row execute function private.audit_row();

create function private.normalize_key(p_key text)
returns text language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p_key, ''), '[^A-Za-z0-9]', '', 'g'))
$$;
revoke all on function private.normalize_key(text) from public, anon, authenticated;

create function private.hash_key(p_key text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(private.normalize_key(p_key), 'UTF8')), 'hex')
$$;
revoke all on function private.hash_key(text) from public, anon, authenticated;

-- 16 caracteres de um alfabeto de 32 (sem 0/O/1/I): 80 bits. Formato VLM-XXXX-XXXX-XXXX-XXXX.
create function private.new_key()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));
  out text := 'VLM';
begin
  for i in 0..15 loop
    if i % 4 = 0 then out := out || '-'; end if;
    out := out || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return out;
end
$$;
revoke all on function private.new_key() from public, anon, authenticated;

create function private.assert_plan(p_product text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.products p where p.id = p_product and p.kind = 'plan' and p.id <> 'free') then
    raise exception 'plano inválido' using errcode = '22023';
  end if;
end
$$;
revoke all on function private.assert_plan(text) from public, anon, authenticated;

create function private.not_banned(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles p where p.id = p_user and p.banned_at is not null)
$$;
revoke all on function private.not_banned(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- ações do cliente (site)
-- Resgatar uma key: 'ok' | 'invalid' (não existe/já tem dono/revogada) | 'banned'.
create function public.license_redeem(p_key text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n int;
begin
  if uid is null or not private.mfa_ok() then raise exception 'acesso negado' using errcode = '42501'; end if;
  if not private.not_banned(uid) then return 'banned'; end if;
  update public.licenses set user_id = uid
   where key_hash = private.hash_key(p_key) and user_id is null and status = 'available';
  get diagnostics n = row_count;
  return case when n = 1 then 'ok' else 'invalid' end;
end
$$;
revoke all on function public.license_redeem(text) from public, anon;
grant execute on function public.license_redeem(text) to authenticated;

-- Pedir uma licença para o admin aprovar: 'ok' | 'limit' (já tem 3 pendentes) | 'banned'.
create function public.license_request(p_product text, p_note text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not private.mfa_ok() then raise exception 'acesso negado' using errcode = '42501'; end if;
  if not private.not_banned(uid) then return 'banned'; end if;
  perform private.assert_plan(p_product);
  perform pg_advisory_xact_lock(hashtext('license_request:' || uid::text));
  if (select count(*) from public.licenses l where l.user_id = uid and l.status = 'pending') >= 3 then
    return 'limit';
  end if;
  insert into public.licenses (product_id, status, user_id, note, created_by)
  values (p_product, 'pending', uid, nullif(left(trim(coalesce(p_note, '')), 200), ''), uid);
  return 'ok';
end
$$;
revoke all on function public.license_request(text, text) from public, anon;
grant execute on function public.license_request(text, text) to authenticated;

-- ---------------------------------------------------------------- ações do admin (site, aal2)
create function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'users', (select count(*) from auth.users),
    'banned', (select count(*) from public.profiles where banned_at is not null),
    'devices', (select count(*) from public.devices where revoked_at is null),
    'pending', (select count(*) from public.licenses where status = 'pending'),
    'active', (select count(*) from public.licenses where status = 'available' and device_id is not null
                 and (expires_at is null or expires_at > now())),
    'unused_keys', (select count(*) from public.licenses where status = 'available' and user_id is null)
  );
end
$$;

create function public.admin_list_users(p_search text default null)
returns table (id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, banned_at timestamptz,
               ban_reason text, is_admin boolean, devices int, licenses int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select u.id, u.email::text, u.created_at, u.last_sign_in_at, p.banned_at, p.ban_reason,
           exists (select 1 from private.admins a where a.user_id = u.id),
           (select count(*)::int from public.devices d where d.user_id = u.id and d.revoked_at is null),
           (select count(*)::int from public.licenses l where l.user_id = u.id and l.status = 'available')
      from auth.users u
      left join public.profiles p on p.id = u.id
     where p_search is null or p_search = '' or u.email ilike '%' || p_search || '%' or u.id::text = p_search
     order by u.created_at desc
     limit 200;
end
$$;

create function public.admin_list_licenses(p_status text default null, p_user uuid default null)
returns table (id uuid, key_hint text, product_id text, duration_days int, status text, user_id uuid, email text,
               device_id uuid, device_name text, note text, created_at timestamptz, activated_at timestamptz,
               expires_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select l.id, l.key_hint, l.product_id, l.duration_days, l.status, l.user_id, u.email::text,
           l.device_id, d.name, l.note, l.created_at, l.activated_at, l.expires_at
      from public.licenses l
      left join auth.users u on u.id = l.user_id
      left join public.devices d on d.id = l.device_id
     where (p_status is null or l.status = p_status) and (p_user is null or l.user_id = p_user)
     order by (l.status = 'pending') desc, l.created_at desc
     limit 300;
end
$$;

create function public.admin_list_devices(p_user uuid)
returns table (id uuid, name text, tpm_backed boolean, created_at timestamptz, last_seen_at timestamptz, revoked_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query select d.id, d.name, d.tpm_backed, d.created_at, d.last_seen_at, d.revoked_at
                 from public.devices d where d.user_id = p_user order by d.created_at desc;
end
$$;

-- Gera keys (mostradas uma única vez; o banco guarda só o hash). p_user preenchido = já entrega ao cliente.
create function public.admin_create_keys(p_product text, p_days int, p_count int, p_note text default null, p_user uuid default null)
returns setof text language plpgsql security definer set search_path = '' as $$
declare
  k text;
begin
  perform private.require_admin();
  perform private.assert_plan(p_product);
  if p_count not between 1 and 50 then raise exception 'quantidade inválida' using errcode = '22023'; end if;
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

-- Aprova (com prazo em dias, ou null = vitalício) ou recusa um pedido pendente.
create function public.admin_decide_license(p_id uuid, p_approve boolean, p_days int default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  perform private.require_admin();
  update public.licenses
     set status = case when p_approve then 'available' else 'rejected' end,
         duration_days = case when p_approve then p_days else duration_days end,
         decided_at = now()
   where id = p_id and status = 'pending';
  get diagnostics n = row_count;
  return n = 1;
end
$$;

-- Solta a licença do PC: o cliente ativa de novo em outro. O prazo já corrido continua valendo.
create function public.admin_reset_hwid(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  perform private.require_admin();
  update public.licenses set device_id = null where id = p_id and device_id is not null;
  get diagnostics n = row_count;
  return n = 1;
end
$$;

-- Troca o plano e/ou ajusta o prazo. p_add_days soma ao vencimento (ou à duração, se ainda não ativou);
-- p_lifetime = true tira o vencimento.
create function public.admin_update_license(p_id uuid, p_product text default null, p_add_days int default null, p_lifetime boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  perform private.require_admin();
  if p_product is not null then perform private.assert_plan(p_product); end if;
  if p_add_days is not null and p_add_days not between -3650 and 3650 then
    raise exception 'dias inválidos' using errcode = '22023';
  end if;
  update public.licenses l
     set product_id = coalesce(p_product, l.product_id),
         duration_days = case
           when p_lifetime then null
           when p_add_days is not null and l.activated_at is null then greatest(1, coalesce(l.duration_days, 0) + p_add_days)
           else l.duration_days end,
         expires_at = case
           when p_lifetime then null
           when p_add_days is not null and l.activated_at is not null then
             coalesce(l.expires_at, now()) + make_interval(days => p_add_days)
           else l.expires_at end
   where l.id = p_id and l.status in ('available', 'pending');
  get diagnostics n = row_count;
  return n = 1;
end
$$;

create function public.admin_revoke_license(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  perform private.require_admin();
  update public.licenses set status = 'revoked', revoked_at = now() where id = p_id and status <> 'revoked';
  get diagnostics n = row_count;
  return n = 1;
end
$$;

-- Banir derruba as sessões do Launcher; o site e a API recusam quem está banido.
create function public.admin_set_ban(p_user uuid, p_banned boolean, p_reason text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  perform private.require_admin();
  if p_user = auth.uid() then raise exception 'não dá para banir a si mesmo' using errcode = '22023'; end if;
  update public.profiles
     set banned_at = case when p_banned then now() else null end,
         ban_reason = case when p_banned then nullif(left(trim(coalesce(p_reason, '')), 200), '') else null end
   where id = p_user;
  get diagnostics n = row_count;
  if p_banned then
    update public.launcher_sessions set revoked_at = now() where user_id = p_user and revoked_at is null;
  end if;
  return n = 1;
end
$$;

create function public.admin_revoke_device(p_device uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  perform private.require_admin();
  update public.devices set revoked_at = now() where id = p_device and revoked_at is null;
  get diagnostics n = row_count;
  return n = 1;
end
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.admin_overview()', 'public.admin_list_users(text)', 'public.admin_list_licenses(text, uuid)',
    'public.admin_list_devices(uuid)', 'public.admin_create_keys(text, int, int, text, uuid)',
    'public.admin_decide_license(uuid, boolean, int)', 'public.admin_reset_hwid(uuid)',
    'public.admin_update_license(uuid, text, int, boolean)', 'public.admin_revoke_license(uuid)',
    'public.admin_set_ban(uuid, boolean, text)', 'public.admin_revoke_device(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

-- ---------------------------------------------------------------- Launcher (chave secreta)
-- Ativa uma licença do usuário neste PC. 'ok' | 'not_found' | 'other_device' | 'expired' | 'banned'.
create function public.launcher_activate_license(p_user uuid, p_device uuid, p_license uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  l public.licenses;
begin
  if not private.not_banned(p_user) then return 'banned'; end if;
  select * into l from public.licenses
   where id = p_license and user_id = p_user and status = 'available' for update;
  if not found then return 'not_found'; end if;
  if l.device_id is not null then
    return case when l.device_id = p_device then 'ok' else 'other_device' end;
  end if;
  if l.expires_at is not null and l.expires_at <= now() then return 'expired'; end if;
  if not exists (select 1 from public.devices d where d.id = p_device and d.user_id = p_user and d.revoked_at is null) then
    return 'not_found';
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
revoke all on function public.launcher_activate_license(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.launcher_activate_license(uuid, uuid, uuid) to service_role;

-- O dono do sistema vira admin rodando, no SQL Editor: insert into private.admins (user_id) select id from auth.users where email = '...';
