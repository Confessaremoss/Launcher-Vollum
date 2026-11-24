-- VELLUM · MFA exigido no próprio banco
-- Quem tem um fator MFA verificado só acessa os próprios dados com sessão aal2,
-- mesmo chamando a API do Supabase direto com a chave publishable (sem passar pelo site).

create function private.mfa_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = auth.uid() and f.status = 'verified'
      )
$$;
revoke all on function private.mfa_ok() from public, anon, authenticated;

-- authenticated precisa enxergar o schema para avaliar as políticas; só esta função é executável.
-- O schema private não é exposto pela API (config.toml: api.schemas = ["public"]).
grant usage on schema private to authenticated;
grant execute on function private.mfa_ok() to authenticated;

create policy profiles_require_mfa on public.profiles
  as restrictive for all to authenticated
  using ((select private.mfa_ok())) with check ((select private.mfa_ok()));

create policy entitlements_require_mfa on public.entitlements
  as restrictive for all to authenticated
  using ((select private.mfa_ok())) with check ((select private.mfa_ok()));

create policy devices_require_mfa on public.devices
  as restrictive for all to authenticated
  using ((select private.mfa_ok())) with check ((select private.mfa_ok()));
