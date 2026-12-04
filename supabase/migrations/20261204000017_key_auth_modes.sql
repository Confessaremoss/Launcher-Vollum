-- VELLUM · Registrar e Entrar separados na tela do Launcher (E-mail + Key). Só acrescenta; nada é apagado.
--
-- launcher_key_auth confere o modo NO BANCO antes de chamar launcher_key_login (o front não decide nada):
--   * register: a key não pode estar vinculada (uso único com dono, ou vários usos já resgatada por esta
--     conta) -> 'already_linked'. O resto (criar conta, prender ao PC, sessão) é o launcher_key_login.
--   * login: o e-mail tem que existir e a key tem que já ser desta conta -> senão 'not_linked'.
-- Falhas do pré-teste contam no mesmo limite de 10 tentativas em 15 min (por IP ou chave do PC).
-- launcher_key_login continua para os Launchers antigos (sem modo).

create function public.launcher_key_auth(
  p_mode text, p_email text, p_hash text, p_public_key text, p_device_name text, p_tpm boolean, p_ip text,
  p_session_public_key text, p_access_hash text, p_refresh_hash text, p_access_expires_at timestamptz, p_refresh_expires_at timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.licenses;
  uid uuid;
  mine boolean := false;
  res text;
begin
  if p_mode is null or p_mode not in ('register', 'login') or p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
     or p_email is null or char_length(p_email) not between 3 and 254 or p_public_key is null or char_length(p_public_key) > 200 then
    return jsonb_build_object('status', 'invalid');
  end if;
  if (select count(*) from public.launcher_key_attempts a
       where not a.ok and a.at > now() - interval '15 minutes'
         and (a.public_key = p_public_key or (p_ip is not null and a.ip = p_ip))) >= 10 then
    return jsonb_build_object('status', 'limit');
  end if;

  select u.id into uid from auth.users u where lower(u.email) = lower(trim(p_email));
  select * into l from public.licenses where key_hash = p_hash;
  if found and uid is not null then
    -- coalesce: key sem dono dá NULL na comparação, e "not NULL" deixaria entrar sem registrar.
    mine := coalesce(case when l.max_uses = 1 then l.user_id = uid
                          else exists (select 1 from public.licenses x where x.parent_id = l.id and x.user_id = uid) end, false);
  end if;

  if p_mode = 'register' and found and ((l.max_uses = 1 and l.user_id is not null) or mine) then
    res := 'already_linked';
  elsif p_mode = 'login' and not mine then
    res := 'not_linked';
  end if;

  if res is not null then
    insert into public.launcher_key_attempts (ip, public_key, ok) values (p_ip, p_public_key, false);
    return jsonb_build_object('status', res);
  end if;

  return public.launcher_key_login(p_email, p_hash, p_public_key, p_device_name, p_tpm, p_ip, p_session_public_key,
    p_access_hash, p_refresh_hash, p_access_expires_at, p_refresh_expires_at);
end
$$;
revoke all on function public.launcher_key_auth(text, text, text, text, text, boolean, text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.launcher_key_auth(text, text, text, text, text, boolean, text, text, text, text, timestamptz, timestamptz) to service_role;
