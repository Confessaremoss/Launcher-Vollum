begin;
select plan(6);

select has_schema('private', 'existe o schema private');
select ok(not exists (select 1 from pg_extension where extname = 'pg_graphql'), 'GraphQL desligado');
select ok(not has_schema_privilege('anon', 'private', 'USAGE'), 'anon sem acesso ao schema private');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private' and c.relkind in ('r', 'v', 'm', 'p') and c.relname <> 'admins'), 0,
  'o schema private só guarda a tabela de admins (fora da API)');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and p.proname !~ '^(admin_|license_redeem$|license_request$|launcher_activate_license$|launcher_spend_tokens$|launcher_spend_tokens_v2$|discord_issue_free_key$|launcher_redeem_key$|launcher_key_login$|launcher_key_auth$)'),
  0, 'SECURITY DEFINER em public só nas RPCs de licença/admin (cada uma checa quem chama)');

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  0, 'toda tabela de public tem RLS ligado');

select * from finish();
rollback;
