-- Criação e consumo de pedidos de conexão: atômicos, só com a chave secreta.
begin;
select plan(13);

insert into auth.users (id, email) values ('11111111-1111-4111-8111-111111111111', 'a@test.dev');

select ok(not has_function_privilege('authenticated', 'public.launcher_create_connect(text,text,text,text,boolean,text,integer,timestamptz,integer,integer,timestamptz)', 'EXECUTE'), 'authenticated não cria pedido');
select ok(not has_function_privilege('authenticated', 'public.launcher_consume_connect(uuid,text,text,text,text,timestamptz,timestamptz,timestamptz)', 'EXECUTE'), 'authenticated não consome pedido');

set local role service_role;
select is(public.launcher_create_connect('BCDF-GHJK', repeat('a', 64), 'pk1', 'PC', true, '1.1.1.1', 50000, now() + interval '10 minutes', 2, 10, now() - interval '15 minutes'), 'ok', 'cria o pedido');
select is(public.launcher_create_connect('BCDF-GHJK', repeat('b', 64), 'pk1', 'PC', true, '1.1.1.1', 50000, now() + interval '10 minutes', 2, 10, now() - interval '15 minutes'), 'collision', 'código curto repetido vira collision');
select is(public.launcher_create_connect('BCDF-GHJL', repeat('c', 64), 'pk2', 'PC', true, '1.1.1.1', 50000, now() + interval '10 minutes', 2, 10, now() - interval '15 minutes'), 'ok', 'segundo pedido do IP');
select is(public.launcher_create_connect('BCDF-GHJM', repeat('d', 64), 'pk3', 'PC', true, '1.1.1.1', 50000, now() + interval '10 minutes', 2, 10, now() - interval '15 minutes'), 'limit', 'terceiro pedido do mesmo IP passa do limite');
select is(public.launcher_create_connect('BCDF-GHJN', repeat('e', 64), 'pk1', 'PC', true, null, 50000, now() + interval '10 minutes', 5, 1, now() - interval '15 minutes'), 'limit', 'limite por chave do dispositivo vale mesmo sem IP');

-- Aprovação (feita pela API): grava dono, aal e o hash da confirmação.
reset role;
update public.launcher_connect_requests set status = 'approved', user_id = '11111111-1111-4111-8111-111111111111', approved_aal = 'aal2',
  approval_hash = repeat('f', 64), decided_at = now() where user_code = 'BCDF-GHJK';

set local role service_role;
select is(public.launcher_consume_connect((select id from public.launcher_connect_requests where user_code = 'BCDF-GHJK'),
  repeat('0', 64), 'spk', repeat('1', 64), repeat('2', 64), now() + interval '15 minutes', now() + interval '30 days', now() - interval '2 minutes') ->> 'status',
  'invalid', 'confirmação errada não consome');
select is(public.launcher_consume_connect((select id from public.launcher_connect_requests where user_code = 'BCDF-GHJK'),
  repeat('f', 64), 'spk', repeat('1', 64), repeat('2', 64), now() + interval '15 minutes', now() + interval '30 days', now() - interval '2 minutes') ->> 'status',
  'ok', 'confirmação certa consome e abre a sessão');
select is(public.launcher_consume_connect((select id from public.launcher_connect_requests where user_code = 'BCDF-GHJK'),
  repeat('f', 64), 'spk', repeat('3', 64), repeat('4', 64), now() + interval '15 minutes', now() + interval '30 days', now() - interval '2 minutes') ->> 'status',
  'invalid', 'não consome duas vezes');
reset role;
select is((select count(*)::int from public.launcher_sessions where aal = 'aal2' and revoked_at is null), 1, 'sessão criada com o aal da aprovação');
select is((select count(*)::int from public.devices where public_key = 'pk1'), 1, 'dispositivo criado');

-- Dispositivo revogado com a mesma chave: não abre sessão.
update public.devices set revoked_at = now() where public_key = 'pk1';
update public.launcher_connect_requests set status = 'approved', user_id = '11111111-1111-4111-8111-111111111111', approved_aal = 'aal1',
  approval_hash = repeat('e', 64), decided_at = now() where user_code = 'BCDF-GHJL';
update public.launcher_connect_requests set device_public_key = 'pk1' where user_code = 'BCDF-GHJL';
set local role service_role;
select is(public.launcher_consume_connect((select id from public.launcher_connect_requests where user_code = 'BCDF-GHJL'),
  repeat('e', 64), 'spk', repeat('5', 64), repeat('6', 64), now() + interval '15 minutes', now() + interval '30 days', now() - interval '2 minutes') ->> 'status',
  'revoked', 'chave de dispositivo revogado não volta');

select * from finish();
rollback;
