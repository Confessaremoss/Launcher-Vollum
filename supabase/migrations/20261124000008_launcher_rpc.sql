-- VELLUM · funções da API do Launcher (só service_role executa)

-- Limpeza de nonces vencidos e de pedidos de conexão com mais de 1 dia. Chamada de vez em quando pela própria API.
create function public.launcher_purge_expired()
returns void language sql set search_path = '' as $$
  delete from public.launcher_nonces where expires_at < now();
  delete from public.launcher_connect_requests where created_at < now() - interval '1 day';
$$;

revoke all on function public.launcher_purge_expired() from public, anon, authenticated;
grant execute on function public.launcher_purge_expired() to service_role;
