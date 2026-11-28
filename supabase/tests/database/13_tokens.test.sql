-- Tokens do plano FREE: só o service_role debita; débito atômico, recusa sem saldo, ciclo renova.
begin;
select plan(7);

insert into auth.users (id, email) values ('31111111-1111-4111-8111-111111111111', 'tokens@test.dev');

select ok(not has_function_privilege('authenticated', 'public.launcher_spend_tokens(uuid, text, int, int, int)', 'EXECUTE'), 'authenticated não debita tokens');
select ok(not has_function_privilege('anon', 'public.launcher_spend_tokens(uuid, text, int, int, int)', 'EXECUTE'), 'anon não debita tokens');
select is(public.launcher_spend_tokens('31111111-1111-4111-8111-111111111111', 'raw', 0, 100, 30), 100, 'carteira nova começa com o saldo do ciclo');
select is(public.launcher_spend_tokens('31111111-1111-4111-8111-111111111111', 'cloth', 15, 100, 30), 85, 'debita o custo');
select is(public.launcher_spend_tokens('31111111-1111-4111-8111-111111111111', 'texture', 90, 100, 30), -1, 'sem saldo: recusa');
select is((select balance from public.token_wallets where user_id = '31111111-1111-4111-8111-111111111111'), 85, 'recusa não debita');
update public.token_wallets set period_start = now() - interval '31 days' where user_id = '31111111-1111-4111-8111-111111111111';
select is(public.launcher_spend_tokens('31111111-1111-4111-8111-111111111111', 'texture', 10, 100, 30), 90, 'ciclo vencido renova para 100 antes de debitar');

select * from finish();
rollback;
