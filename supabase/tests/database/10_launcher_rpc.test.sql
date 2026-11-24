-- Funções usadas pela API do Launcher: só service_role executa.
begin;
select plan(6);

insert into auth.users (id, email) values ('11111111-1111-4111-8111-111111111111', 'a@test.dev');
insert into public.launcher_pending (id, kind, user_id, device_public_key, payload_enc, expires_at)
values ('cccccccc-0000-4000-8000-000000000001', 'login_mfa', '11111111-1111-4111-8111-111111111111', 'pk', 'x', now() + interval '5 minutes');
insert into public.launcher_nonces (scope, nonce, expires_at) values ('s', 'velho', now() - interval '1 minute'), ('s', 'novo', now() + interval '1 minute');

select ok(not has_function_privilege('authenticated', 'public.launcher_bump_pending(uuid)', 'EXECUTE'), 'authenticated não incrementa tentativas');
select ok(not has_function_privilege('anon', 'public.launcher_purge_expired()', 'EXECUTE'), 'anon não limpa nada');

set local role service_role;
select is(public.launcher_bump_pending('cccccccc-0000-4000-8000-000000000001'), 1, 'primeiro incremento');
select is(public.launcher_bump_pending('cccccccc-0000-4000-8000-000000000001'), 2, 'incremento é atômico e acumula');
select lives_ok($$ select public.launcher_purge_expired() $$, 'limpeza roda com a chave secreta');
reset role;
select is((select array_agg(nonce) from public.launcher_nonces), array['novo'], 'só os nonces vencidos foram apagados');

select * from finish();
rollback;
