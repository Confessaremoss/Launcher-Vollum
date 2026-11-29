-- Keys avançadas: vários usos, tokens por key, bloqueio, prazo de resgate e tokens do admin.
begin;
select plan(24);

insert into auth.users (id, email) values
  ('b0000000-0000-4000-8000-00000000000a', 'adm15@test.dev'),
  ('b1111111-1111-4111-8111-111111111111', 'k1@test.dev'),
  ('b2222222-2222-4222-8222-222222222222', 'k2@test.dev'),
  ('b3333333-3333-4333-8333-333333333333', 'k3@test.dev');
insert into private.admins (user_id) values ('b0000000-0000-4000-8000-00000000000a');
-- k1 e k2 no mesmo PC; k3 em outro.
insert into public.devices (id, user_id, name, public_key, tpm_backed) values
  ('c1111111-0000-4000-8000-000000000001', 'b1111111-1111-4111-8111-111111111111', 'PC', 'pk15-same', true),
  ('c1111111-0000-4000-8000-000000000002', 'b2222222-2222-4222-8222-222222222222', 'PC', 'pk15-same', true),
  ('c1111111-0000-4000-8000-000000000003', 'b3333333-3333-4333-8333-333333333333', 'PC', 'pk15-other', true);

create temp table k15 (name text primary key, k text);
grant all on k15 to authenticated;
create temp table l15 (name text primary key, id uuid);
grant all on l15 to authenticated, service_role;

set local role authenticated;
set local request.jwt.claims to '{"sub":"b1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';
select throws_ok($$ select public.admin_create_keys_v2('free', null, 1, null, null, 2, 'amount', 50, null) $$, '42501', null, 'cliente não gera key avançada');
select throws_ok($$ select public.admin_adjust_tokens('b1111111-1111-4111-8111-111111111111', 'unlimited') $$, '42501', null, 'cliente não mexe em tokens');

set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000a","role":"authenticated","aal":"aal2"}';
insert into k15 select 'multi', public.admin_create_keys_v2('free', null, 1, 'lote', null, 2, 'amount', 50, null);
insert into k15 select 'unlim', public.admin_create_keys_v2('free', 30, 1, null, null, 1, 'unlimited', null, null);
select throws_ok($$ select public.admin_create_keys_v2('pro', 30, 1, null, 'b1111111-1111-4111-8111-111111111111', 3, 'plan', null, null) $$, '22023', null, 'key de vários usos não tem dono');
select throws_ok($$ select public.admin_create_keys_v2('pro', 30, 1, null, null, 1, 'amount', null, null) $$, '22023', null, 'modo amount exige quantidade');
select throws_ok($$ select public.admin_create_keys_v2('pro', 30, 1, null, null, 1, 'plan', null, now() - interval '1 day') $$, '22023', null, 'prazo de resgate no passado recusado');

-- Vários usos: cada conta resgata uma vez; esgota no limite.
set local request.jwt.claims to '{"sub":"b1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';
select is(public.license_redeem((select k from k15 where name = 'multi')), 'ok', 'k1 resgata a key de 2 usos');
select is(public.license_redeem((select k from k15 where name = 'multi')), 'already', 'k1 não resgata de novo');
select is(public.license_redeem((select k from k15 where name = 'unlim')), 'ok', 'k1 resgata a key ilimitada de uso único');
set local request.jwt.claims to '{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1"}';
select is(public.license_redeem((select k from k15 where name = 'multi')), 'ok', 'k2 resgata (2º uso)');
set local request.jwt.claims to '{"sub":"b3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal1"}';
select is(public.license_redeem((select k from k15 where name = 'multi')), 'used_up', 'k3: usos esgotados');
select is(public.license_redeem((select k from k15 where name = 'unlim')), 'invalid', 'uso único já resgatado');
reset role;

insert into l15 select 'k1', id from public.licenses where user_id = 'b1111111-1111-4111-8111-111111111111' and tokens_mode = 'amount';
insert into l15 select 'k2', id from public.licenses where user_id = 'b2222222-2222-4222-8222-222222222222' and tokens_mode = 'amount';
insert into l15 select 'unl', id from public.licenses where user_id = 'b1111111-1111-4111-8111-111111111111' and tokens_mode = 'unlimited';
select is((select uses from public.licenses where key_hash is not null and note = 'lote'), 2, 'molde contou 2 usos');

-- Ativação: lote de tokens soma ao saldo; vale uma vez por PC.
set local role service_role;
select is(public.launcher_activate_license('b1111111-1111-4111-8111-111111111111', 'c1111111-0000-4000-8000-000000000001', (select id from l15 where name = 'k1')), 'ok', 'k1 ativa o lote');
select is(public.launcher_activate_license('b2222222-2222-4222-8222-222222222222', 'c1111111-0000-4000-8000-000000000002', (select id from l15 where name = 'k2')), 'used_on_pc', 'mesmo PC, outra conta: recusa');
select is(public.launcher_activate_license('b1111111-1111-4111-8111-111111111111', 'c1111111-0000-4000-8000-000000000001', (select id from l15 where name = 'unl')), 'ok', 'lote de tokens não bloqueia outra key grátis especial');
reset role;
select is((select balance from public.token_wallets where user_id = 'b1111111-1111-4111-8111-111111111111'), 50, 'lote somou 50 tokens');

-- Carteira ilimitada (admin) não debita; ciclo nunca baixa o saldo.
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000a","role":"authenticated","aal":"aal2"}';
select ok(public.admin_adjust_tokens('b1111111-1111-4111-8111-111111111111', 'add', 200, 'bônus'), 'admin soma tokens');
reset role;
select is((select balance from public.token_wallets where user_id = 'b1111111-1111-4111-8111-111111111111'), 250, 'saldo 250');
update public.token_wallets set period_start = now() - interval '31 days' where user_id = 'b1111111-1111-4111-8111-111111111111';
set local role service_role;
select is(public.launcher_spend_tokens_v2('b1111111-1111-4111-8111-111111111111', 'cloth', 15, 100, 30, null) ->> 'balance', '235', 'virada do ciclo não corta o extra');
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000a","role":"authenticated","aal":"aal2"}';
select ok(public.admin_adjust_tokens('b1111111-1111-4111-8111-111111111111', 'unlimited'), 'admin libera ilimitado');
reset role;
set local role service_role;
select is(public.launcher_spend_tokens_v2('b1111111-1111-4111-8111-111111111111', 'vehicle', 25, 100, 30, null) ->> 'unlimited', 'true', 'ilimitado não debita');
reset role;
select is((select balance from public.token_wallets where user_id = 'b1111111-1111-4111-8111-111111111111'), 235, 'saldo intacto no ilimitado');

-- Bloqueio: bloqueada não ativa.
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-00000000000a","role":"authenticated","aal":"aal2"}';
select ok(public.admin_block_license((select id from l15 where name = 'k2'), true), 'admin bloqueia');
reset role;
set local role service_role;
select is(public.launcher_activate_license('b2222222-2222-4222-8222-222222222222', 'c1111111-0000-4000-8000-000000000002', (select id from l15 where name = 'k2')), 'not_found', 'bloqueada não ativa');
reset role;

select * from finish();
rollback;
