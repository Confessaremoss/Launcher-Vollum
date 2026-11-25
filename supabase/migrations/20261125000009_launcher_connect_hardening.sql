-- VELLUM · conexão do Launcher endurecida (revisão de segurança)
-- 1) Confirmação por loopback: depois da aprovação, o site manda o navegador para http://127.0.0.1:<porta>/callback
--    com um token de uso único. Só o Launcher que está NO MESMO PC recebe esse token; sem ele o pedido não é consumido.
--    Isso derruba o golpe de "aprove este link para liberar seu VIP" (phishing de device code).
-- 2) Criar pedido (com limite por IP e por chave) e consumir pedido (dispositivo + sessão) viram operações atômicas.
-- 3) Tentativas de aprovar/consultar pelo site entram num limite por usuário.

alter table public.launcher_connect_requests
  add column loopback_port int check (loopback_port between 1024 and 65535),
  add column approval_hash text check (approval_hash ~ '^[0-9a-f]{64}$');
alter table public.launcher_connect_requests
  drop constraint if exists launcher_connect_requests_check;
alter table public.launcher_connect_requests
  add constraint launcher_connect_requests_decision_check
  check (status not in ('approved', 'consumed') or (user_id is not null and approved_aal is not null and approval_hash is not null and decided_at is not null));
create index launcher_connect_requests_key_idx on public.launcher_connect_requests (device_public_key, created_at);

create table public.launcher_site_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  ok boolean not null,
  at timestamptz not null default now()
);
create index launcher_site_attempts_user_idx on public.launcher_site_attempts (user_id, at);
alter table public.launcher_site_attempts enable row level security;
revoke all on public.launcher_site_attempts from anon, authenticated;

-- Cria o pedido respeitando os limites, sem corrida (trava por IP e por chave dentro da transação).
-- Devolve 'ok', 'limit' ou 'collision' (código curto repetido: a API sorteia outro).
create function public.launcher_create_connect(
  p_user_code text, p_device_code_hash text, p_device_public_key text, p_device_name text, p_tpm boolean,
  p_ip text, p_port int, p_expires_at timestamptz, p_max_per_ip int, p_max_per_key int, p_since timestamptz
) returns text language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('vellum_connect_key:' || p_device_public_key));
  if p_ip is not null then
    perform pg_advisory_xact_lock(hashtext('vellum_connect_ip:' || p_ip));
    if (select count(*) from public.launcher_connect_requests where requester_ip = p_ip and created_at >= p_since) >= p_max_per_ip then
      return 'limit';
    end if;
  end if;
  if (select count(*) from public.launcher_connect_requests where device_public_key = p_device_public_key and created_at >= p_since) >= p_max_per_key then
    return 'limit';
  end if;
  insert into public.launcher_connect_requests
    (user_code, device_code_hash, device_public_key, device_name, tpm_backed, requester_ip, loopback_port, expires_at)
  values (p_user_code, p_device_code_hash, p_device_public_key, p_device_name, p_tpm, p_ip, p_port, p_expires_at);
  return 'ok';
exception when unique_violation then
  return 'collision';
end
$$;

-- Consome o pedido aprovado (com a confirmação do loopback) e abre a sessão numa transação só:
-- marca consumido, cria/acha o dispositivo, derruba sessões antigas dele e cria a nova.
-- Devolve {status: ok|invalid|expired|revoked, user_id, device_id, aal}.
create function public.launcher_consume_connect(
  p_id uuid, p_approval_hash text, p_session_public_key text, p_access_hash text, p_refresh_hash text,
  p_access_expires_at timestamptz, p_refresh_expires_at timestamptz, p_decided_after timestamptz
) returns jsonb language plpgsql set search_path = '' as $$
declare
  r public.launcher_connect_requests;
  dev_id uuid;
  dev_revoked timestamptz;
begin
  select * into r from public.launcher_connect_requests where id = p_id for update;
  if not found or r.status <> 'approved' or r.approval_hash is distinct from p_approval_hash then
    return jsonb_build_object('status', 'invalid');
  end if;
  if r.decided_at < p_decided_after then
    return jsonb_build_object('status', 'expired');
  end if;
  update public.launcher_connect_requests set status = 'consumed' where id = p_id;

  select id, revoked_at into dev_id, dev_revoked from public.devices where user_id = r.user_id and public_key = r.device_public_key;
  if dev_id is null then
    insert into public.devices (user_id, name, public_key, tpm_backed)
    values (r.user_id, r.device_name, r.device_public_key, r.tpm_backed) returning id into dev_id;
  elsif dev_revoked is not null then
    return jsonb_build_object('status', 'revoked');
  end if;

  update public.launcher_sessions set revoked_at = now() where device_id = dev_id and revoked_at is null;
  insert into public.launcher_sessions
    (user_id, device_id, access_hash, refresh_hash, session_public_key, aal, access_expires_at, refresh_expires_at)
  values (r.user_id, dev_id, p_access_hash, p_refresh_hash, p_session_public_key, r.approved_aal, p_access_expires_at, p_refresh_expires_at);
  return jsonb_build_object('status', 'ok', 'user_id', r.user_id, 'device_id', dev_id, 'aal', r.approved_aal);
end
$$;

revoke all on function public.launcher_create_connect(text, text, text, text, boolean, text, int, timestamptz, int, int, timestamptz) from public, anon, authenticated;
revoke all on function public.launcher_consume_connect(uuid, text, text, text, text, timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.launcher_create_connect(text, text, text, text, boolean, text, int, timestamptz, int, int, timestamptz) to service_role;
grant execute on function public.launcher_consume_connect(uuid, text, text, text, text, timestamptz, timestamptz, timestamptz) to service_role;

-- Limpeza também das tentativas do site.
create or replace function public.launcher_purge_expired()
returns void language sql set search_path = '' as $$
  delete from public.launcher_nonces where expires_at < now();
  delete from public.launcher_connect_requests where created_at < now() - interval '1 day';
  delete from public.launcher_site_attempts where at < now() - interval '1 day';
$$;
