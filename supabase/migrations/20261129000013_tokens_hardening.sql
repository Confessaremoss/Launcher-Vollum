-- VELLUM · tokens: idempotência por exportação e extrato imutável (append-only).
-- Mesma Idempotency-Key = mesma operação: repete a resposta sem debitar de novo; chave reaproveitada
-- com outra ação é recusada. O extrato não aceita UPDATE/TRUNCATE; DELETE só na exclusão da conta.

alter table public.token_ledger add column idempotency_key uuid;
create unique index token_ledger_user_idem_key on public.token_ledger (user_id, idempotency_key) where idempotency_key is not null;

create function private.token_ledger_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from auth.users u where u.id = old.user_id) then
    return old; -- cascata da exclusão da conta
  end if;
  raise exception 'token_ledger é append-only (%)', tg_op using errcode = '42501';
end
$$;
revoke all on function private.token_ledger_append_only() from public, anon, authenticated;

create trigger token_ledger_no_update before update or delete on public.token_ledger
  for each row execute function private.token_ledger_append_only();
create trigger token_ledger_no_truncate before truncate on public.token_ledger
  for each statement execute function private.token_ledger_append_only();

-- Débito atômico e idempotente. status: ok | replay | insufficient | conflict.
create function public.launcher_spend_tokens_v2(p_user uuid, p_action text, p_cost int, p_allowance int, p_period_days int, p_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b int;
  prev record;
begin
  if p_cost < 0 or p_allowance < 0 or p_period_days < 1 then
    raise exception 'parametros invalidos' using errcode = '22023';
  end if;
  insert into public.token_wallets (user_id, balance) values (p_user, p_allowance) on conflict (user_id) do nothing;
  -- Trava a carteira: requisições paralelas do mesmo usuário passam uma de cada vez.
  select balance into b from public.token_wallets where user_id = p_user for update;
  if p_key is not null then
    select action, cost, balance_after into prev from public.token_ledger where user_id = p_user and idempotency_key = p_key;
    if found then
      if prev.action <> p_action then
        return jsonb_build_object('status', 'conflict');
      end if;
      return jsonb_build_object('status', 'replay', 'balance', b);
    end if;
  end if;
  update public.token_wallets set balance = p_allowance, period_start = now(), updated_at = now()
    where user_id = p_user and period_start <= now() - make_interval(days => p_period_days)
    returning balance into b;
  if b is null then
    select balance into b from public.token_wallets where user_id = p_user;
  end if;
  if b < p_cost then
    return jsonb_build_object('status', 'insufficient', 'balance', b);
  end if;
  if p_cost = 0 then
    return jsonb_build_object('status', 'ok', 'balance', b);
  end if;
  update public.token_wallets set balance = balance - p_cost, updated_at = now() where user_id = p_user returning balance into b;
  insert into public.token_ledger (user_id, action, cost, balance_after, idempotency_key) values (p_user, p_action, p_cost, b, p_key);
  return jsonb_build_object('status', 'ok', 'balance', b);
end
$$;
revoke all on function public.launcher_spend_tokens_v2(uuid, text, int, int, int, uuid) from public, anon, authenticated;
grant execute on function public.launcher_spend_tokens_v2(uuid, text, int, int, int, uuid) to service_role;
