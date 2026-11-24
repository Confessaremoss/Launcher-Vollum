begin;
select plan(14);

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'a@test.dev'),
  ('22222222-2222-4222-8222-222222222222', 'b@test.dev');
insert into public.devices (id, user_id, name, public_key, tpm_backed) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'PC de A', 'pk-a1', true),
  ('aaaaaaaa-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'Notebook de A', 'pk-a2', false),
  ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'PC de B', 'pk-b1', true);

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';

select is((select count(*)::int from public.devices), 2, 'A vê só os próprios dispositivos');
select lives_ok($$ update public.devices set name = 'Estúdio' where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'A renomeia o próprio');
select is((select name from public.devices where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'Estúdio', 'o nome mudou');
update public.devices set name = 'hack' where id = 'bbbbbbbb-0000-4000-8000-000000000001';
select throws_ok($$ update public.devices set public_key = 'x' where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, '42501', null, 'A não troca a chave pública');
select throws_ok($$ update public.devices set user_id = '22222222-2222-4222-8222-222222222222' $$, '42501', null, 'A não troca o dono');
select throws_ok($$ update public.devices set tpm_backed = true $$, '42501', null, 'A não muda tpm_backed');
select throws_ok($$ insert into public.devices (user_id, name, public_key, tpm_backed) values (auth.uid(), 'x', 'pk', true) $$, '42501', null, 'A não cria dispositivo');
select throws_ok($$ delete from public.devices $$, '42501', null, 'A não apaga dispositivo');

select lives_ok($$ update public.devices set revoked_at = '2000-01-01' where id = 'aaaaaaaa-0000-4000-8000-000000000002' $$, 'A revoga o próprio');
select ok((select revoked_at > now() - interval '1 minute' from public.devices where id = 'aaaaaaaa-0000-4000-8000-000000000002'), 'a data de revogação é a do servidor, não a enviada');
select throws_ok($$ update public.devices set revoked_at = null where id = 'aaaaaaaa-0000-4000-8000-000000000002' $$, 'P0001', null, 'A não desfaz a revogação');
select throws_ok($$ update public.devices set name = 'volta' where id = 'aaaaaaaa-0000-4000-8000-000000000002' $$, 'P0001', null, 'dispositivo revogado não é renomeado');

reset role;
select is((select name from public.devices where id = 'bbbbbbbb-0000-4000-8000-000000000001'), 'PC de B', 'o dispositivo de B ficou intacto');

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok($$ select * from public.devices $$, '42501', null, 'anon não lê dispositivos');

select * from finish();
rollback;
