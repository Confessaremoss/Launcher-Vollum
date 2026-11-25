-- Licenças por PC e área administrativa: só admin com 2FA (aal2) mexe; o cliente só resgata/pede o que é dele.
begin;
select plan(30);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'admin@test.dev'),
  ('11111111-1111-4111-8111-111111111111', 'cliente@test.dev'),
  ('22222222-2222-4222-8222-222222222222', 'outro@test.dev');
insert into private.admins (user_id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.devices (id, user_id, name, public_key, tpm_backed) values
  ('d1111111-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'PC 1', 'pk-1', true),
  ('d1111111-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'PC 2', 'pk-2', true);

create temp table keys (k text);
grant all on keys to authenticated;
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, service_role;

set local role authenticated;

-- Cliente comum não é admin.
set local request.jwt.claims to '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';
select is(public.admin_status(), 'none', 'cliente não é admin');
select throws_ok($$ select public.admin_overview() $$, '42501', null, 'cliente não vê o painel');
select throws_ok($$ select public.admin_create_keys('pro', 30, 1) $$, '42501', null, 'cliente não gera key');

-- Admin sem 2FA na sessão: bloqueado.
set local request.jwt.claims to '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal1"}';
select is(public.admin_status(), 'needs_mfa', 'admin com aal1 precisa de 2FA');
select throws_ok($$ select public.admin_overview() $$, '42501', null, 'admin aal1 não entra');

-- Admin com aal2 gera keys.
set local request.jwt.claims to '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}';
select is(public.admin_status(), 'ok', 'admin aal2 entra');
insert into keys select public.admin_create_keys('pro', 30, 2, 'teste');
select is((select count(*)::int from keys), 2, 'gerou 2 keys');
select ok((select bool_and(k ~ '^VLM(-[A-Z2-9]{4}){4}$') from keys), 'formato VLM-XXXX-XXXX-XXXX-XXXX');
select throws_ok($$ select public.admin_create_keys('free', 30, 1) $$, '22023', null, 'não gera key do plano free');
select throws_ok($$ select public.admin_create_keys('pro', 30, 51) $$, '22023', null, 'no máximo 50 por vez');

-- Cliente resgata uma key (formato flexível: minúsculas e sem traços).
set local request.jwt.claims to '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';
select is(public.license_redeem((select lower(replace(k, '-', '')) from keys order by k limit 1)), 'ok', 'resgata a key');
select is(public.license_redeem((select k from keys order by k limit 1)), 'invalid', 'mesma key não resgata de novo');
select is(public.license_redeem('VLM-AAAA-AAAA-AAAA-AAAA'), 'invalid', 'key inventada não resgata');
select is((select count(*)::int from public.licenses), 1, 'cliente só vê a licença dele');
insert into ids select 'redeemed', id from public.licenses;

-- Pedido para o admin aprovar; no máximo 3 pendentes.
select is(public.license_request('studio', 'quero testar'), 'ok', 'pede licença');
do $$ begin perform public.license_request('pro', null); perform public.license_request('pro', null); end $$;
select is(public.license_request('pro', null), 'limit', 'quarto pedido pendente é barrado');
select throws_ok($$ select public.license_request('free', null) $$, '22023', null, 'não pede o plano free');
select throws_ok($$ update public.licenses set status = 'available' $$, '42501', null, 'cliente não altera licença direto');

-- Admin aprova, reseta HWID, estende, bane.
set local request.jwt.claims to '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}';
insert into ids select 'requested', id from public.admin_list_licenses('pending') where product_id = 'studio';
select ok(public.admin_decide_license((select id from ids where name = 'requested'), true, null), 'aprova pedido como vitalício');
select ok(not public.admin_decide_license((select id from ids where name = 'requested'), false), 'não decide duas vezes');
select is((select count(*)::int from public.admin_list_users('cliente')), 1, 'busca usuário por e-mail');

-- Launcher ativa no PC 1; no PC 2 é recusado (HWID).
reset role;
set local role service_role;
select is(public.launcher_activate_license('11111111-1111-4111-8111-111111111111', 'd1111111-0000-4000-8000-000000000001',
  (select id from ids where name = 'redeemed')), 'ok', 'ativa no PC 1');
select is(public.launcher_activate_license('11111111-1111-4111-8111-111111111111', 'd1111111-0000-4000-8000-000000000002',
  (select id from ids where name = 'redeemed')), 'other_device', 'presa ao PC 1: PC 2 recusado');
select is(public.launcher_activate_license('22222222-2222-4222-8222-222222222222', 'd1111111-0000-4000-8000-000000000001',
  (select id from ids where name = 'redeemed')), 'not_found', 'outro usuário não ativa licença alheia');
reset role;
select ok((select expires_at between now() + interval '29 days' and now() + interval '31 days'
             from public.licenses where id = (select id from ids where name = 'redeemed')), 'prazo de 30 dias começou na ativação');

set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}';
select ok(public.admin_reset_hwid((select id from ids where name = 'redeemed')), 'reset de HWID');
reset role;
set local role service_role;
select is(public.launcher_activate_license('11111111-1111-4111-8111-111111111111', 'd1111111-0000-4000-8000-000000000002',
  (select id from ids where name = 'redeemed')), 'ok', 'depois do reset ativa no PC 2');

set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}';
select ok(public.admin_set_ban('11111111-1111-4111-8111-111111111111', true, 'chargeback'), 'bane o cliente');
reset role;
set local role service_role;
select is(public.launcher_activate_license('11111111-1111-4111-8111-111111111111', 'd1111111-0000-4000-8000-000000000002',
  (select id from ids where name = 'redeemed')), 'banned', 'banido não ativa');
reset role;
select ok((select count(*) > 0 from public.audit_log where target_table = 'licenses'), 'ações em licenças vão para o audit_log');

select * from finish();
rollback;
