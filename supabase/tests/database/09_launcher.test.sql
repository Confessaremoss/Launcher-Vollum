-- Tabelas da API do Launcher: só a API (chave secreta) mexe. Revogar dispositivo derruba as sessões dele.
begin;
select plan(9);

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
select throws_ok($$ select * from public.launcher_pending $$, '42501', null, 'usuário não lê logins pendentes');
select throws_ok($$ select * from public.launcher_nonces $$, '42501', null, 'usuário não lê nonces');
select throws_ok($$ select * from public.launcher_login_attempts $$, '42501', null, 'usuário não lê tentativas de login');

-- Revogar pelo site/API derruba as sessões daquele dispositivo.
update public.devices set revoked_at = now() where id = 'aaaaaaaa-0000-4000-8000-000000000001';
reset role;
select ok((select revoked_at is not null from public.launcher_sessions where access_hash = 'ah1'), 'revogar o dispositivo revoga a sessão');

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok($$ select * from public.launcher_sessions $$, '42501', null, 'anon não lê sessões');

reset role;
select throws_ok($$ insert into public.launcher_nonces (scope, nonce, expires_at) values ('s', 'n1', now() + interval '2 minutes'), ('s', 'n1', now() + interval '2 minutes') $$,
  '23505', null, 'nonce repetido no mesmo escopo é recusado');
select throws_ok($$ insert into public.launcher_sessions (user_id, device_id, access_hash, refresh_hash, session_public_key, aal, access_expires_at, refresh_expires_at)
  values ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', 'ah1', 'rh2', 'spk', 'aal1', now(), now()) $$,
  '23505', null, 'hash de token é único');

select * from finish();
rollback;
