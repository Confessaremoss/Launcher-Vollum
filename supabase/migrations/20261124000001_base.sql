-- VELLUM · base endurecida
-- Nega tudo por padrão: cada tabela nova em public precisa de grants explícitos.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- O Launcher e o site não usam GraphQL; menos superfície exposta.
drop extension if exists pg_graphql;

-- O Supabase concede tudo a anon/authenticated em objetos novos de public; revogamos o padrão.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
-- O EXECUTE para PUBLIC é um padrão global do Postgres: só some com um revoke sem "in schema".
alter default privileges revoke execute on functions from public;
