begin;
select plan(5);

select has_schema('private', 'existe o schema private');
select ok(not exists (select 1 from pg_extension where extname = 'pg_graphql'), 'GraphQL desligado');
select ok(not has_schema_privilege('anon', 'private', 'USAGE'), 'anon sem acesso ao schema private');
select ok(not has_schema_privilege('authenticated', 'private', 'USAGE'), 'authenticated sem acesso ao schema private');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef),
  0, 'nenhuma função SECURITY DEFINER no schema public');

select * from finish();
rollback;
