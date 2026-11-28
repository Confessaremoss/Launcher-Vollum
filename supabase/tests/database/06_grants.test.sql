-- Mapa completo do que anon e authenticated podem tocar em public. Qualquer grant novo quebra este teste
-- de propósito: quem adicionar uma tabela tem que decidir as permissões e atualizar aqui.
begin;
select plan(3);

select is(
  (select array_agg(table_name || ':' || privilege_type order by table_name, privilege_type)
     from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'),
  array['products:SELECT'],
  'anon só lê o catálogo');

select is(
  (select array_agg(table_name || ':' || privilege_type order by table_name, privilege_type)
     from information_schema.role_table_grants where grantee = 'authenticated' and table_schema = 'public'),
  array['devices:SELECT', 'entitlements:SELECT', 'licenses:SELECT', 'my_entitlements:SELECT', 'products:SELECT', 'profiles:SELECT', 'token_ledger:SELECT', 'token_wallets:SELECT'],
  'authenticated só lê (escritas por coluna estão abaixo)');

select is(
  (select array_agg(table_name || '.' || column_name || ':' || privilege_type order by table_name, column_name)
     from information_schema.column_privileges
    where grantee = 'authenticated' and table_schema = 'public' and privilege_type <> 'SELECT'),
  array['devices.name:UPDATE', 'devices.revoked_at:UPDATE', 'profiles.display_name:UPDATE'],
  'authenticated só escreve nome/revogação de dispositivo e display_name');

select * from finish();
rollback;
