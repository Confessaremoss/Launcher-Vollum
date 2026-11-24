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

-- Login aguardando código MFA ou ativação de MFA em andamento. payload_enc = JSON cifrado (AES-GCM) pela API.
create table public.launcher_pending (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('login_mfa', 'mfa_enroll')),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_public_key text not null,
  payload_enc text not null,
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- Anti-replay: cada nonce vale uma vez por escopo (chave de dispositivo ou de sessão) até expirar.
create table public.launcher_nonces (
  scope text not null,
  nonce text not null,
  expires_at timestamptz not null,
  primary key (scope, nonce)
);
create index launcher_nonces_expires_idx on public.launcher_nonces (expires_at);

-- Limite de tentativas de login por e-mail (hash) e por IP.
create table public.launcher_login_attempts (
  id bigint generated always as identity primary key,
  email_hash text not null,
  ip text not null,
  success boolean not null,
  at timestamptz not null default now()
);
create index launcher_login_attempts_email_idx on public.launcher_login_attempts (email_hash, at);
create index launcher_login_attempts_ip_idx on public.launcher_login_attempts (ip, at);

alter table public.launcher_sessions enable row level security;
alter table public.launcher_pending enable row level security;
alter table public.launcher_nonces enable row level security;
alter table public.launcher_login_attempts enable row level security;
revoke all on public.launcher_sessions, public.launcher_pending, public.launcher_nonces, public.launcher_login_attempts
  from anon, authenticated;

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
