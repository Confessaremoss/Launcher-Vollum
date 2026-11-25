-- Tabelas da API do Launcher: só a API (chave secreta) mexe. Revogar dispositivo derruba as sessões dele.
begin;
select plan(13);

insert into auth.users (id, email) values ('11111111-1111-4111-8111-111111111111', 'a@test.dev');
insert into public.devices (id, user_id, name, public_key, tpm_backed) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'PC', 'pk-a1', true);
insert into public.launcher_sessions (user_id, device_id, access_hash, refresh_hash, session_public_key, aal, access_expires_at, refresh_expires_at)
values ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', 'ah1', 'rh1', 'spk', 'aal1', now() + interval '15 minutes', now() + interval '30 days');

select throws_ok($$ insert into public.devices (user_id, name, public_key, tpm_backed) values ('11111111-1111-4111-8111-111111111111', 'dup', 'pk-a1', false) $$,
  '23505', null, 'a mesma chave não vira dois dispositivos do mesmo usuário');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';
select throws_ok($$ select * from public.launcher_sessions $$, '42501', null, 'usuário não lê sessões do Launcher');
select throws_ok($$ select * from public.launcher_connect_requests $$, '42501', null, 'usuário não lê pedidos de conexão');
select throws_ok($$ update public.launcher_connect_requests set status = 'approved' $$, '42501', null, 'usuário não aprova pedido direto no banco');
select throws_ok($$ select * from public.launcher_nonces $$, '42501', null, 'usuário não lê nonces');

-- Revogar pelo site/API derruba as sessões daquele dispositivo.
update public.devices set revoked_at = now() where id = 'aaaaaaaa-0000-4000-8000-000000000001';
reset role;
select ok((select revoked_at is not null from public.launcher_sessions where access_hash = 'ah1'), 'revogar o dispositivo revoga a sessão');

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok($$ select * from public.launcher_sessions $$, '42501', null, 'anon não lê sessões');
select throws_ok($$ select * from public.launcher_connect_requests $$, '42501', null, 'anon não lê pedidos de conexão');

reset role;
select throws_ok($$ insert into public.launcher_nonces (scope, nonce, expires_at) values ('s', 'n1', now() + interval '2 minutes'), ('s', 'n1', now() + interval '2 minutes') $$,
  '23505', null, 'nonce repetido no mesmo escopo é recusado');
select throws_ok($$ insert into public.launcher_sessions (user_id, device_id, access_hash, refresh_hash, session_public_key, aal, access_expires_at, refresh_expires_at)
  values ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', 'ah1', 'rh2', 'spk', 'aal1', now(), now()) $$,
  '23505', null, 'hash de token é único');

select throws_ok($$ insert into public.launcher_connect_requests (user_code, device_code_hash, device_public_key, device_name, tpm_backed)
  values ('bcdf-ghjk', repeat('a', 64), 'pk', 'PC', true) $$, '23514', null, 'código fora do formato é recusado');
select throws_ok($$ insert into public.launcher_connect_requests (user_code, device_code_hash, device_public_key, device_name, tpm_backed, status)
  values ('BCDF-GHJK', repeat('b', 64), 'pk', 'PC', true, 'approved') $$, '23514', null, 'aprovado sem dono é recusado');
select lives_ok($$ insert into public.launcher_connect_requests (user_code, device_code_hash, device_public_key, device_name, tpm_backed)
  values ('BCDF-GHJK', repeat('c', 64), 'pk', 'PC', true) $$, 'pedido pendente válido');

select * from finish();
rollback;
