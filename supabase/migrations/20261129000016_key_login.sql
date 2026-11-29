-- VELLUM · entrar no Launcher com E-mail + Key (sem senha). Só acrescenta; nada é apagado.
--
-- A key é a credencial e fica presa ao PC (HWID) na primeira entrada: e-mail + key só abrem o
-- Launcher no PC em que a key foi ativada. Regras:
--   * key com dono: o e-mail tem que ser o da conta dona;
--   * key sem dono + e-mail novo: a API cria a conta (sem senha) e repete a chamada;
--   * key sem dono + conta existente: só se a conta ainda não tem nenhuma key (evita alguém prender a
--     própria key na conta de outra pessoa e entrar nela). Conta com key entra com uma key dela e
--     resgata as novas em Licenças;
--   * key de vários usos: cada conta tem a sua licença (resgatada na primeira entrada);
--   * resgate, ativação no PC e sessão acontecem juntos: se a ativação falhar, nada fica gravado;
--   * limite: 10 falhas em 15 min por IP ou por chave do PC.

alter table public.launcher_sessions drop constraint launcher_sessions_aal_check;
alter table public.launcher_sessions add constraint launcher_sessions_aal_check check (aal in ('aal1', 'aal2', 'key'));

create table public.launcher_key_attempts (
  id bigint generated always as identity primary key,
  ip text,
  public_key text not null,
  ok boolean not null,
  at timestamptz not null default now()
);
create index launcher_key_attempts_ip_idx on public.launcher_key_attempts (ip, at) where not ok;
create index launcher_key_attempts_pk_idx on public.launcher_key_attempts (public_key, at) where not ok;
alter table public.launcher_key_attempts enable row level security;
revoke all on public.launcher_key_attempts from anon, authenticated;

-- status: ok (+ user_id, device_id) | new_account | invalid | limit | account_has_keys | other_device |
-- expired | key_expired | used_up | free_used | used_on_pc | banned | device_banned.
create function public.launcher_key_login(
  p_email text, p_hash text, p_public_key text, p_device_name text, p_tpm boolean, p_ip text,
  p_session_public_key text, p_access_hash text, p_refresh_hash text, p_access_expires_at timestamptz, p_refresh_expires_at timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.licenses;
  uid uuid;
  target uuid;
  dev_id uuid;
  r text;
  res text := 'ok';
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_email is null or char_length(p_email) not between 3 and 254
     or p_public_key is null or char_length(p_public_key) > 200 then
    return jsonb_build_object('status', 'invalid');
  end if;
  if (select count(*) from public.launcher_key_attempts a
       where not a.ok and a.at > now() - interval '15 minutes'
         and (a.public_key = p_public_key or (p_ip is not null and a.ip = p_ip))) >= 10 then
    return jsonb_build_object('status', 'limit');
  end if;
  if private.device_banned(p_public_key) then return jsonb_build_object('status', 'device_banned'); end if;

  select u.id into uid from auth.users u where lower(u.email) = lower(trim(p_email));
  begin
    select * into l from public.licenses where key_hash = p_hash for update;
    if not found or l.status <> 'available' then raise exception using errcode = 'P0001', message = 'invalid'; end if;

    if l.max_uses = 1 and l.user_id is not null then
      if uid is distinct from l.user_id then raise exception using errcode = 'P0001', message = 'invalid'; end if;
      target := l.id;
    else
      if uid is not null and l.max_uses <> 1 then
        select x.id into target from public.licenses x where x.parent_id = l.id and x.user_id = uid;
      end if;
      if target is null then
        if uid is null then raise exception using errcode = 'P0001', message = 'new_account'; end if;
        if exists (select 1 from public.licenses x where x.user_id = uid) then
          raise exception using errcode = 'P0001', message = 'account_has_keys';
        end if;
        r := private.redeem_key(uid, p_hash);
        if r <> 'ok' then
          raise exception using errcode = 'P0001', message = case r when 'expired' then 'key_expired' when 'invalid' then 'invalid' else r end;
        end if;
        select x.id into target from public.licenses x
         where x.user_id = uid and (x.id = l.id or x.parent_id = l.id) order by x.created_at desc limit 1;
      end if;
    end if;
    if not private.not_banned(uid) then raise exception using errcode = 'P0001', message = 'banned'; end if;

    -- Mesmo PC (mesma chave): reaproveita a linha do dispositivo; se tinha sido desconectado, volta.
    select d.id into dev_id from public.devices d where d.user_id = uid and d.public_key = p_public_key;
    if dev_id is null then
      insert into public.devices (user_id, name, public_key, tpm_backed)
      values (uid, left(coalesce(nullif(trim(p_device_name), ''), 'Windows'), 40), p_public_key, coalesce(p_tpm, false))
      returning id into dev_id;
    else
      update public.devices set revoked_at = null where id = dev_id and revoked_at is not null;
    end if;

    r := public.launcher_activate_license(uid, dev_id, target);
    if r <> 'ok' then raise exception using errcode = 'P0001', message = r; end if;

    update public.launcher_sessions set revoked_at = now() where device_id = dev_id and revoked_at is null;
    insert into public.launcher_sessions
      (user_id, device_id, access_hash, refresh_hash, session_public_key, aal, access_expires_at, refresh_expires_at)
    values (uid, dev_id, p_access_hash, p_refresh_hash, p_session_public_key, 'key', p_access_expires_at, p_refresh_expires_at);
  exception when sqlstate 'P0001' then
    res := sqlerrm;
  end;

  if res = 'new_account' then return jsonb_build_object('status', res); end if;
  insert into public.launcher_key_attempts (ip, public_key, ok) values (p_ip, p_public_key, res = 'ok');
  if res <> 'ok' then return jsonb_build_object('status', res); end if;
  return jsonb_build_object('status', 'ok', 'user_id', uid, 'device_id', dev_id);
end
$$;
revoke all on function public.launcher_key_login(text, text, text, text, boolean, text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.launcher_key_login(text, text, text, text, boolean, text, text, text, text, timestamptz, timestamptz) to service_role;

create or replace function public.launcher_purge_expired()
returns void language sql set search_path = '' as $$
  delete from public.launcher_nonces where expires_at < now();
  delete from public.launcher_connect_requests where created_at < now() - interval '1 day';
  delete from public.launcher_site_attempts where at < now() - interval '1 day';
  delete from public.launcher_key_attempts where at < now() - interval '1 day';
$$;
