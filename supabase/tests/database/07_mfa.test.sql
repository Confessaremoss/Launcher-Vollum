-- Quem ativou MFA precisa de sessão aal2 para tocar nos próprios dados, mesmo chamando a API direto.
begin;
select plan(10);

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'com-mfa@test.dev'),
  ('22222222-2222-4222-8222-222222222222', 'sem-mfa@test.dev');
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at) values
  (gen_random_uuid(), '11111111-1111-4111-8111-111111111111', 'totp', 'verified', now(), now()),
  (gen_random_uuid(), '22222222-2222-4222-8222-222222222222', 'totp', 'unverified', now(), now());
insert into public.devices (id, user_id, name, public_key, tpm_backed) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'PC', 'pk-a', true),
  ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'PC', 'pk-b', true);
insert into public.entitlements (user_id, product_id, source) values ('11111111-1111-4111-8111-111111111111', 'pro', 'admin');

set local role authenticated;

-- Com MFA, sessão só com senha (aal1): não vê nem altera nada.
set local request.jwt.claims to '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';
select is((select count(*)::int from public.devices), 0, 'com MFA + aal1: não vê dispositivos');
select is((select count(*)::int from public.entitlements), 0, 'com MFA + aal1: não vê entitlements');
select is((select count(*)::int from public.profiles), 0, 'com MFA + aal1: não vê profile');
update public.devices set name = 'hack-aal1' where id = 'aaaaaaaa-0000-4000-8000-000000000001';

-- Com MFA e aal2: tudo normal.
set local request.jwt.claims to '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2"}';
select is((select name from public.devices), 'PC', 'o update em aal1 não teve efeito');
select is((select count(*)::int from public.devices), 1, 'com MFA + aal2: vê o dispositivo');
select is((select count(*)::int from public.my_entitlements), 1, 'com MFA + aal2: vê o plano');

-- Sem MFA verificado (fator pendente não conta): aal1 basta.
set local request.jwt.claims to '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1"}';
select is((select count(*)::int from public.devices), 1, 'sem MFA verificado: aal1 vê o dispositivo');
select lives_ok($$ update public.devices set name = 'Estúdio' where id = 'bbbbbbbb-0000-4000-8000-000000000001' $$, 'sem MFA verificado: aal1 renomeia');

-- A função de checagem é a única coisa do schema private que authenticated pode executar.
select ok(has_function_privilege('authenticated', 'private.mfa_ok()', 'EXECUTE'), 'authenticated executa private.mfa_ok()');
select ok(not has_function_privilege('authenticated', 'private.handle_new_user()', 'EXECUTE'), 'authenticated não executa outras funções de private');

select * from finish();
rollback;
