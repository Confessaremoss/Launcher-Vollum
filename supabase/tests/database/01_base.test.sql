begin;
select plan(6);

select has_schema('private', 'existe o schema private');
select ok(not exists (select 1 from pg_extension where extname = 'pg_graphql'), 'GraphQL desligado');
select ok(not has_schema_privilege('anon', 'private', 'USAGE'), 'anon sem acesso ao schema private');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private' and c.relkind in ('r', 'v', 'm', 'p')), 0, 'o schema private não guarda tabelas nem views');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef),
  0, 'nenhuma função SECURITY DEFINER no schema public');

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  0, 'toda tabela de public tem RLS ligado');

select * from finish();
rollback;
