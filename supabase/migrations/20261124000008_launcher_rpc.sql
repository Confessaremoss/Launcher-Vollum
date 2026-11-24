-- VELLUM · funções da API do Launcher (só service_role executa)

-- Incremento atômico de tentativas de código (evita corrida com requisições paralelas).
create function public.launcher_bump_pending(p_id uuid)
returns int language sql set search_path = '' as $$
  update public.launcher_pending set attempts = attempts + 1 where id = p_id returning attempts
$$;

-- Limpeza de nonces, pendentes e tentativas vencidos. Chamada de vez em quando pela própria API.
create function public.launcher_purge_expired()
returns void language sql set search_path = '' as $$
  delete from public.launcher_nonces where expires_at < now();
  delete from public.launcher_pending where expires_at < now();
  delete from public.launcher_login_attempts where at < now() - interval '1 day';
$$;

revoke all on function public.launcher_bump_pending(uuid) from public, anon, authenticated;
revoke all on function public.launcher_purge_expired() from public, anon, authenticated;
grant execute on function public.launcher_bump_pending(uuid) to service_role;
grant execute on function public.launcher_purge_expired() to service_role;
