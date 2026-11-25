-- VELLUM · estado da API do Launcher
-- Só a API (Edge Function com a chave secreta) lê e escreve: nenhum grant para anon/authenticated.
-- Tokens nunca são guardados, só o hash SHA-256.

-- Um dispositivo = uma chave pública (do TPM) por usuário.
alter table public.devices add constraint devices_user_key_unique unique (user_id, public_key);

create table public.launcher_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id uuid not null references public.devices (id) on delete cascade,
  access_hash text not null unique,
  refresh_hash text not null unique,
  session_public_key text not null,
  aal text not null check (aal in ('aal1', 'aal2')),
  created_at timestamptz not null default now(),
  access_expires_at timestamptz not null,
  refresh_expires_at timestamptz not null,
  revoked_at timestamptz
);
create index launcher_sessions_user_idx on public.launcher_sessions (user_id) where revoked_at is null;
create index launcher_sessions_device_idx on public.launcher_sessions (device_id) where revoked_at is null;

-- Conexão pelo navegador: o Launcher pede (com a chave do dispositivo), a pessoa confere o código curto
-- e aprova no site, logada e com MFA. O Launcher nunca vê senha nem token do Supabase.
create table public.launcher_connect_requests (
  id uuid primary key default gen_random_uuid(),
  user_code text not null unique check (user_code ~ '^[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  device_code_hash text not null unique check (device_code_hash ~ '^[0-9a-f]{64}$'),
  device_public_key text not null,
  device_name text not null check (char_length(device_name) between 1 and 40),
  tpm_backed boolean not null,
  requester_ip text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'consumed')),
  user_id uuid references auth.users (id) on delete cascade,
  approved_aal text check (approved_aal in ('aal1', 'aal2')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  decided_at timestamptz,
  check (status not in ('approved', 'consumed') or (user_id is not null and approved_aal is not null))
);
create index launcher_connect_requests_ip_idx on public.launcher_connect_requests (requester_ip, created_at);

-- Anti-replay: cada nonce vale uma vez por escopo (chave de dispositivo ou de sessão) até expirar.
create table public.launcher_nonces (
  scope text not null,
  nonce text not null,
  expires_at timestamptz not null,
  primary key (scope, nonce)
);
create index launcher_nonces_expires_idx on public.launcher_nonces (expires_at);

alter table public.launcher_sessions enable row level security;
alter table public.launcher_connect_requests enable row level security;
alter table public.launcher_nonces enable row level security;
revoke all on public.launcher_sessions, public.launcher_connect_requests, public.launcher_nonces from anon, authenticated;

-- Revogar um dispositivo (pelo Launcher ou pelo banco) derruba as sessões dele na hora.
create function private.revoke_device_sessions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.revoked_at is not null and old.revoked_at is null then
    update public.launcher_sessions set revoked_at = now()
    where device_id = new.id and revoked_at is null;
  end if;
  return null;
end
$$;
revoke all on function private.revoke_device_sessions() from public, anon, authenticated;

create trigger devices_revoke_sessions
  after update of revoked_at on public.devices
  for each row execute function private.revoke_device_sessions();
