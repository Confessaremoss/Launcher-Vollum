-- Nenhuma função do projeto (schemas public e private) é executável por anon/authenticated,
-- exceto private.mfa_ok(), usada pelas políticas de RLS. Funções de extensões ficam de fora.
begin;
select plan(3);

create function private.funcao_nova_sem_revoke() returns int language sql as $$ select 1 $$;
select ok(not has_function_privilege('authenticated', 'private.funcao_nova_sem_revoke()', 'EXECUTE'), 'função nova nasce sem EXECUTE para PUBLIC');
drop function private.funcao_nova_sem_revoke();

select is(
  (select array_agg(n.nspname || '.' || p.proname order by 1)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and has_function_privilege('anon', p.oid, 'EXECUTE')),
  null::text[],
  'anon não executa nenhuma função do projeto');

select is(
  (select array_agg(n.nspname || '.' || p.proname order by 1)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  array['private.mfa_ok'],
  'authenticated só executa private.mfa_ok()');

select * from finish();
rollback;
