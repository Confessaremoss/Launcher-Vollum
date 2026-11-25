-- Funções usadas pela API do Launcher: só service_role executa.
begin;
select plan(5);

insert into public.launcher_nonces (scope, nonce, expires_at) values ('s', 'velho', now() - interval '1 minute'), ('s', 'novo', now() + interval '1 minute');
insert into public.launcher_connect_requests (user_code, device_code_hash, device_public_key, device_name, tpm_backed, created_at, expires_at) values
  ('BCDF-GHJK', repeat('a', 64), 'pk', 'PC', true, now() - interval '2 days', now() - interval '2 days' + interval '10 minutes'),
  ('BCDF-GHJL', repeat('b', 64), 'pk', 'PC', true, now(), now() + interval '10 minutes');

select ok(not has_function_privilege('anon', 'public.launcher_purge_expired()', 'EXECUTE'), 'anon não limpa nada');
select ok(not has_function_privilege('authenticated', 'public.launcher_purge_expired()', 'EXECUTE'), 'authenticated não limpa nada');

set local role service_role;
select lives_ok($$ select public.launcher_purge_expired() $$, 'limpeza roda com a chave secreta');
reset role;
select is((select array_agg(nonce) from public.launcher_nonces), array['novo'], 'só os nonces vencidos foram apagados');
select is((select array_agg(user_code) from public.launcher_connect_requests), array['BCDF-GHJL'], 'pedidos de conexão antigos foram apagados');

select * from finish();
rollback;
