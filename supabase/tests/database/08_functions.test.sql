-- Nenhuma função do projeto (schemas public e private) é executável por anon/authenticated,
-- exceto private.mfa_ok() (políticas de RLS) e as RPCs do cliente e do admin, listadas abaixo de propósito:
-- função nova executável pelo usuário logado precisa entrar nesta lista conscientemente. Funções de extensões ficam de fora.
begin;
select plan(3);

create function private.funcao_nova_sem_revoke() returns int language sql as $$ select 1 $$;
select ok(not has_function_privilege('authenticated', 'private.funcao_nova_sem_revoke()', 'EXECUTE'), 'função nova nasce sem EXECUTE para PUBLIC');
drop function private.funcao_nova_sem_revoke();

select is(
  (select array_agg(n.nspname || '.' || p.proname order by n.nspname || '.' || p.proname)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and has_function_privilege('anon', p.oid, 'EXECUTE')),
  null::text[],
  'anon não executa nenhuma função do projeto');

select is(
  (select array_agg(n.nspname || '.' || p.proname order by n.nspname || '.' || p.proname)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  array['private.mfa_ok', 'public.admin_adjust_tokens', 'public.admin_audit', 'public.admin_ban_hwid', 'public.admin_block_license',
          'public.admin_create_keys', 'public.admin_create_keys_v2', 'public.admin_decide_license',
          'public.admin_grant', 'public.admin_list_devices', 'public.admin_list_hwids',
          'public.admin_list_licenses', 'public.admin_list_licenses_v2', 'public.admin_list_users', 'public.admin_overview', 'public.admin_reset_hwid',
          'public.admin_revoke', 'public.admin_revoke_device', 'public.admin_revoke_license', 'public.admin_set_ban',
          'public.admin_set_tokens', 'public.admin_status', 'public.admin_unban_hwid',
          'public.admin_update_key', 'public.admin_update_license', 'public.admin_user_tokens', 'public.license_redeem', 'public.license_request'],
  'authenticated só executa mfa_ok e as RPCs de cliente/admin');

select * from finish();
rollback;
