-- Registrar x Entrar (launcher_key_auth): o modo é conferido no banco, não no Launcher.
begin;
select plan(9);

insert into auth.users (id, email) values
  ('d1700000-0000-4000-8000-000000000001', 'dono17@test.dev'),
  ('d1700000-0000-4000-8000-000000000002', 'livre17@test.dev');
-- Key com dono (hash 'd'), key sem dono (hash 'e').
insert into public.licenses (id, product_id, status, user_id, key_hash) values
  ('e1700000-0000-4000-8000-000000000001', 'pro', 'available', 'd1700000-0000-4000-8000-000000000001', repeat('d', 64)),
  ('e1700000-0000-4000-8000-000000000002', 'pro', 'available', null, repeat('e', 64));

create function pg_temp.auth(p_mode text, p_email text, p_hash text, p_pk text, p_n int) returns text language sql as $$
  select public.launcher_key_auth(p_mode, p_email, p_hash, p_pk, 'PC', true, '10.0.17.1', 'spk',
    'a17' || p_n || repeat('x', 40), 'r17' || p_n || repeat('x', 40), now() + interval '15 minutes', now() + interval '30 days') ->> 'status'
$$;
grant execute on function pg_temp.auth(text, text, text, text, int) to service_role;

set local role service_role;

select is(pg_temp.auth('register', 'outro17@test.dev', repeat('d', 64), 'pk17-a', 1), 'already_linked', 'registrar com key que já tem dono: recusa');
select is(pg_temp.auth('register', 'dono17@test.dev', repeat('d', 64), 'pk17-a', 2), 'already_linked', 'registrar a própria key de novo: manda usar Entrar');
select is(pg_temp.auth('login', 'outro17@test.dev', repeat('d', 64), 'pk17-a', 3), 'not_linked', 'entrar com e-mail que não é o dono: recusa');
select is(pg_temp.auth('login', 'livre17@test.dev', repeat('e', 64), 'pk17-b', 4), 'not_linked', 'entrar com key ainda sem vínculo: manda registrar');
select is(pg_temp.auth('login', 'dono17@test.dev', repeat('d', 64), 'pk17-a', 5), 'ok', 'entrar com e-mail + key do dono: entra');
select is(pg_temp.auth('register', 'livre17@test.dev', repeat('e', 64), 'pk17-b', 6), 'ok', 'registrar key livre: vincula e entra');
select is((select user_id from public.licenses where id = 'e1700000-0000-4000-8000-000000000002'), 'd1700000-0000-4000-8000-000000000002'::uuid, 'key ficou vinculada ao e-mail');
select is(pg_temp.auth('outro', 'livre17@test.dev', repeat('e', 64), 'pk17-b', 7), 'invalid', 'modo desconhecido: inválido');

reset role;
select is((select count(*)::int from public.launcher_key_attempts where public_key in ('pk17-a', 'pk17-b') and not ok), 4, 'recusas do pré-teste contam no limite de tentativas');

select * from finish();
rollback;
