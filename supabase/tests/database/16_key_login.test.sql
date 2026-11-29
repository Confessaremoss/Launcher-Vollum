-- Entrar no Launcher com E-mail + Key: key presa ao PC, e-mail da conta dona, conta nova, limite de tentativas.
begin;
select plan(13);

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-000000000001', 'dono@test.dev'),
  ('d0000000-0000-4000-8000-000000000002', 'temkey@test.dev'),
  ('d0000000-0000-4000-8000-000000000003', 'vazia@test.dev');
-- Key com dono (hash 'a'), key sem dono (hash 'b'), key já usada pela conta temkey (hash 'c').
insert into public.licenses (id, product_id, status, user_id, key_hash) values
  ('e0000000-0000-4000-8000-000000000001', 'pro', 'available', 'd0000000-0000-4000-8000-000000000001', repeat('a', 64)),
  ('e0000000-0000-4000-8000-000000000002', 'pro', 'available', null, repeat('b', 64)),
  ('e0000000-0000-4000-8000-000000000003', 'free', 'available', 'd0000000-0000-4000-8000-000000000002', repeat('c', 64));

create function pg_temp.login(p_email text, p_hash text, p_pk text, p_n int) returns text language sql as $$
  select public.launcher_key_login(p_email, p_hash, p_pk, 'PC', true, '10.0.0.1', 'spk',
    'acc' || p_n || repeat('x', 40), 'ref' || p_n || repeat('x', 40), now() + interval '15 minutes', now() + interval '30 days') ->> 'status'
$$;
grant execute on function pg_temp.login(text, text, text, int) to service_role;

set local role service_role;

select is(pg_temp.login('dono@test.dev', repeat('a', 64), 'pk16-a', 1), 'ok', 'e-mail + key da conta: entra');
select is((select aal from public.launcher_sessions where access_hash = 'acc1' || repeat('x', 40)), 'key', 'sessão marcada como entrada por key');
select is((select d.public_key from public.licenses l join public.devices d on d.id = l.device_id where l.id = 'e0000000-0000-4000-8000-000000000001'), 'pk16-a', 'key ficou presa a este PC');
select is(pg_temp.login('dono@test.dev', repeat('a', 64), 'pk16-b', 2), 'other_device', 'mesma key em outro PC: recusa');
select is(pg_temp.login('outro@test.dev', repeat('a', 64), 'pk16-a', 3), 'invalid', 'e-mail errado: recusa');
select is(pg_temp.login('novo@test.dev', repeat('b', 64), 'pk16-c', 4), 'new_account', 'key sem dono + e-mail novo: pede para criar a conta');
select is(pg_temp.login('temkey@test.dev', repeat('b', 64), 'pk16-c', 5), 'account_has_keys', 'conta que já tem key não recebe key nova por aqui');
select is(pg_temp.login('vazia@test.dev', repeat('b', 64), 'pk16-c', 6), 'ok', 'conta sem key resgata e entra');
select is((select user_id from public.licenses where id = 'e0000000-0000-4000-8000-000000000002'), 'd0000000-0000-4000-8000-000000000003'::uuid, 'key resgatada para a conta');
select is((select count(*)::int from public.launcher_sessions where device_id = (select device_id from public.licenses where id = 'e0000000-0000-4000-8000-000000000001') and revoked_at is null), 1, 'uma sessão ativa por PC');

reset role;

-- Limite de tentativas: 10 falhas por chave do PC em 15 min.
insert into public.launcher_key_attempts (ip, public_key, ok) select '10.9.9.9', 'pk16-spam', false from generate_series(1, 10);
set local role service_role;
select is(pg_temp.login('dono@test.dev', repeat('a', 64), 'pk16-spam', 7), 'limit', 'muitas falhas: bloqueia');
reset role;

select ok(not has_function_privilege('authenticated', 'public.launcher_key_login(text, text, text, text, boolean, text, text, text, text, timestamptz, timestamptz)', 'EXECUTE'), 'authenticated não chama');
select ok(not has_function_privilege('anon', 'public.launcher_key_login(text, text, text, text, boolean, text, text, text, text, timestamptz, timestamptz)', 'EXECUTE'), 'anon não chama');

select * from finish();
rollback;
