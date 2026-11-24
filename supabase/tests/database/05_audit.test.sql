begin;
select plan(10);

insert into auth.users (id, email) values ('11111111-1111-4111-8111-111111111111', 'a@test.dev');
insert into public.devices (id, user_id, name, public_key, tpm_backed) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'PC de A', 'pk-a1', true);

-- Concessão feita pelo backend (sem JWT de usuário): actor nulo.
insert into public.entitlements (user_id, product_id, source) values ('11111111-1111-4111-8111-111111111111', 'pro', 'admin');
select is((select count(*)::int from public.audit_log where action = 'entitlements.insert'), 1, 'concessão de plano gera auditoria');
select is((select actor from public.audit_log where action = 'entitlements.insert'), null::uuid, 'concessão pelo backend tem actor nulo');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';
update public.devices set name = 'Estúdio' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select throws_ok($$ select * from public.audit_log $$, '42501', null, 'usuário não lê auditoria');
select throws_ok($$ insert into public.audit_log (action, target_table, target_id) values ('x', 'x', 'x') $$, '42501', null, 'usuário não escreve auditoria direto');

reset role;
select is((select count(*)::int from public.audit_log where action = 'devices.update'), 1, 'renomear dispositivo gera auditoria');
select is((select actor from public.audit_log where action = 'devices.update'), '11111111-1111-4111-8111-111111111111'::uuid, 'actor é o usuário que renomeou');
select is((select data -> 'new' ->> 'name' from public.audit_log where action = 'devices.update'), 'Estúdio', 'auditoria guarda o valor novo');

set local role service_role;
select throws_ok($$ update public.audit_log set action = 'apagado' $$, '42501', null, 'nem a chave secreta altera auditoria');
select throws_ok($$ delete from public.audit_log $$, '42501', null, 'nem a chave secreta apaga auditoria');
select throws_ok($$ insert into public.audit_log (action, target_table, target_id) values ('forjado', 'x', 'x') $$, '42501', null, 'nem a chave secreta forja linha de auditoria');

select * from finish();
rollback;
