begin;
select plan(11);

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'a@test.dev'),
  ('22222222-2222-4222-8222-222222222222', 'b@test.dev');
insert into public.products (id, kind, name, rank, active) values ('addon_antigo', 'addon', 'Add-on antigo', 0, false);
insert into public.entitlements (user_id, product_id, source) values
  ('11111111-1111-4111-8111-111111111111', 'pro', 'admin'),
  ('11111111-1111-4111-8111-111111111111', 'addon_antigo', 'admin'),
  ('22222222-2222-4222-8222-222222222222', 'studio', 'admin');

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is((select array_agg(id order by rank) from public.products), array['free','pro','studio','enterprise'], 'anon vê só os planos ativos, em ordem');
select throws_ok($$ select * from public.entitlements $$, '42501', null, 'anon não lê entitlements');
select throws_ok($$ select * from public.my_entitlements $$, '42501', null, 'anon não lê my_entitlements');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';
select is((select count(*)::int from public.entitlements), 2, 'A vê só os próprios entitlements');
select is((select array_agg(product_id || ':' || product_kind order by product_id) from public.my_entitlements),
  array['addon_antigo:addon','pro:plan'], 'my_entitlements de A, incluindo produto desativado que A possui');
select is((select count(*)::int from public.products where id = 'addon_antigo'), 1, 'A vê o produto desativado que possui');
select throws_ok($$ insert into public.entitlements (user_id, product_id, source) values (auth.uid(), 'enterprise', 'admin') $$, '42501', null, 'A não se concede plano');
select throws_ok($$ update public.entitlements set expires_at = null $$, '42501', null, 'A não altera entitlements');
select throws_ok($$ delete from public.entitlements $$, '42501', null, 'A não apaga entitlements');
select throws_ok($$ insert into public.products (id, kind, name, rank) values ('x', 'plan', 'x', 9) $$, '42501', null, 'A não cria produto');

set local request.jwt.claims to '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1"}';
select is((select count(*)::int from public.products where id = 'addon_antigo'), 0, 'B não vê o produto desativado que não possui');

select * from finish();
rollback;
