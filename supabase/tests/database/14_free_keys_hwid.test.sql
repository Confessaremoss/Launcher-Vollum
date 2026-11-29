-- Key grátis presa ao HWID (uma por PC e por conta), ban de HWID e emissão pelo Discord.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('a1111111-1111-4111-8111-111111111111', 'free1@test.dev'),
  ('a2222222-2222-4222-8222-222222222222', 'free2@test.dev');
-- Mesmo PC (mesma chave) em duas contas; e um PC diferente.
insert into public.devices (id, user_id, name, public_key, tpm_backed) values
  ('e1111111-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111', 'PC', 'pk-same', true),
  ('e1111111-0000-4000-8000-000000000002', 'a2222222-2222-4222-8222-222222222222', 'PC', 'pk-same', true),
  ('e1111111-0000-4000-8000-000000000003', 'a2222222-2222-4222-8222-222222222222', 'Outro PC', 'pk-other', true);
insert into public.licenses (id, product_id, status, user_id, key_hash) values
  ('f1111111-0000-4000-8000-000000000001', 'free', 'available', 'a1111111-1111-4111-8111-111111111111', repeat('a', 64)),
  ('f1111111-0000-4000-8000-000000000002', 'free', 'available', 'a2222222-2222-4222-8222-222222222222', repeat('b', 64)),
  ('f1111111-0000-4000-8000-000000000003', 'free', 'available', 'a2222222-2222-4222-8222-222222222222', repeat('c', 64));

-- ID de Discord fictício montado em tempo de execução (18 dígitos).
create temp table dc as select repeat('7', 18) as uid;
grant select on dc to service_role;

set local role service_role;
select is(public.launcher_activate_license('a1111111-1111-4111-8111-111111111111', 'e1111111-0000-4000-8000-000000000001', 'f1111111-0000-4000-8000-000000000001'), 'ok', 'key grátis ativa no PC');
select is(public.launcher_activate_license('a2222222-2222-4222-8222-222222222222', 'e1111111-0000-4000-8000-000000000002', 'f1111111-0000-4000-8000-000000000002'), 'free_used', 'outra conta no mesmo PC: recusada');
select is(public.launcher_activate_license('a2222222-2222-4222-8222-222222222222', 'e1111111-0000-4000-8000-000000000003', 'f1111111-0000-4000-8000-000000000002'), 'ok', 'em outro PC a outra conta ativa');
select is(public.launcher_activate_license('a2222222-2222-4222-8222-222222222222', 'e1111111-0000-4000-8000-000000000003', 'f1111111-0000-4000-8000-000000000003'), 'free_used', 'segunda key grátis na mesma conta: recusada');
select is(public.launcher_activate_license('a2222222-2222-4222-8222-222222222222', 'e1111111-0000-4000-8000-000000000002', 'f1111111-0000-4000-8000-000000000002'), 'other_device', 'key presa ao HWID: não muda de PC');

-- Discord: uma por conta, ID validado.
select is(public.discord_issue_free_key((select uid from dc)) ->> 'status', 'ok', 'Discord gera key');
select is(public.discord_issue_free_key((select uid from dc)) ->> 'status', 'exists', 'mesma conta do Discord não gera outra');
select is(public.discord_issue_free_key('abc') ->> 'status', 'invalid', 'ID inválido recusado');
select is((select product_id from public.licenses where discord_user_id = (select uid from dc)), 'free', 'key do Discord é do plano free');
reset role;

-- Ban de HWID: bloqueia ativação e derruba os dispositivos com essa chave.
insert into public.device_bans (public_key, reason) values ('pk-same', 'teste');
set local role service_role;
select is(public.launcher_activate_license('a1111111-1111-4111-8111-111111111111', 'e1111111-0000-4000-8000-000000000001', 'f1111111-0000-4000-8000-000000000001'), 'device_banned', 'HWID banido não ativa');
reset role;
select ok(not has_function_privilege('authenticated', 'public.discord_issue_free_key(text)', 'EXECUTE'), 'cliente não chama a emissão do Discord');
select ok(not has_table_privilege('authenticated', 'public.device_bans', 'SELECT'), 'cliente não lê a lista de bans');

select * from finish();
rollback;
