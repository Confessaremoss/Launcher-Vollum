begin;
select plan(9);

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'a@test.dev'),
  ('22222222-2222-4222-8222-222222222222', 'b@test.dev');

select is((select count(*)::int from public.profiles), 2, 'criar usuário cria o profile');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';

select is((select count(*)::int from public.profiles), 1, 'A só enxerga o próprio profile');
select is((select id from public.profiles), '11111111-1111-4111-8111-111111111111'::uuid, 'o profile visível é o de A');
select lives_ok($$ update public.profiles set display_name = 'Gabriel' where id = auth.uid() $$, 'A muda o próprio display_name');
update public.profiles set display_name = 'hack' where id = '22222222-2222-4222-8222-222222222222';
select throws_ok($$ update public.profiles set id = gen_random_uuid() $$, '42501', null, 'A não muda o id');
select throws_ok($$ insert into public.profiles (id) values (gen_random_uuid()) $$, '42501', null, 'A não insere profile');
select throws_ok($$ delete from public.profiles $$, '42501', null, 'A não apaga profile');

reset role;
select is((select display_name from public.profiles where id = '22222222-2222-4222-8222-222222222222'), null, 'o profile de B ficou intacto');

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok($$ select * from public.profiles $$, '42501', null, 'anon não lê profiles');

select * from finish();
rollback;
