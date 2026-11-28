-- VELLUM · tokens do plano FREE (100 por ciclo de 30 dias). Planos pagos não gastam tokens.
-- Saldo e extrato só mudam pela API do Launcher (chave secreta); o usuário só lê os seus.

create table public.token_wallets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  balance int not null check (balance >= 0),
  period_start timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.token_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null check (action ~ '^[a-z_]{2,20}$'),
  cost int not null check (cost >= 0),
  balance_after int not null check (balance_after >= 0),
  created_at timestamptz not null default now()
);
create index token_ledger_user_created_idx on public.token_ledger (user_id, created_at desc);

alter table public.token_wallets enable row level security;
alter table public.token_ledger enable row level security;
revoke all on public.token_wallets, public.token_ledger from anon, authenticated;
grant select on public.token_wallets, public.token_ledger to authenticated;
create policy token_wallets_select_own on public.token_wallets for select to authenticated using (user_id = (select auth.uid()));
create policy token_ledger_select_own on public.token_ledger for select to authenticated using (user_id = (select auth.uid()));

-- Atômico: cria a carteira com o saldo do ciclo, renova o ciclo vencido e debita.
-- Retorna o saldo novo, ou -1 se não houver tokens suficientes (nada é debitado).
create function public.launcher_spend_tokens(p_user uuid, p_action text, p_cost int, p_allowance int, p_period_days int)
returns int language plpgsql security definer set search_path = '' as $$
declare b int;
begin
  if p_cost < 0 or p_allowance < 0 or p_period_days < 1 then
    raise exception 'parametros invalidos' using errcode = '22023';
  end if;
  insert into public.token_wallets (user_id, balance) values (p_user, p_allowance) on conflict (user_id) do nothing;
  select balance into b from public.token_wallets where user_id = p_user for update;
  update public.token_wallets set balance = p_allowance, period_start = now(), updated_at = now()
    where user_id = p_user and period_start <= now() - make_interval(days => p_period_days)
    returning balance into b;
  if b is null then
    select balance into b from public.token_wallets where user_id = p_user;
  end if;
  if b < p_cost then
    return -1;
  end if;
  if p_cost = 0 then
    return b;
  end if;
  update public.token_wallets set balance = balance - p_cost, updated_at = now() where user_id = p_user returning balance into b;
  insert into public.token_ledger (user_id, action, cost, balance_after) values (p_user, p_action, p_cost, b);
  return b;
end
$$;
revoke all on function public.launcher_spend_tokens(uuid, text, int, int, int) from public, anon, authenticated;
grant execute on function public.launcher_spend_tokens(uuid, text, int, int, int) to service_role;
