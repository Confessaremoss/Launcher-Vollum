-- VELLUM · log de auditoria, só de inserção
-- Ninguém altera nem apaga linhas, nem a chave secreta. Escrito apenas pelos triggers.

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  target_table text not null,
  target_id text not null,
  data jsonb not null default '{}'::jsonb
);
create index audit_log_target_idx on public.audit_log (target_table, target_id);

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated, service_role;
-- service_role só lê (o futuro app de admin). Inserir é exclusivo dos triggers (SECURITY DEFINER do dono),
-- então nem a chave secreta forja, altera ou apaga uma linha.
grant select on public.audit_log to service_role;

create function private.audit_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  row_id text;
begin
  row_id := case when tg_op = 'DELETE' then (to_jsonb(old) ->> 'id') else (to_jsonb(new) ->> 'id') end;
  insert into public.audit_log (actor, action, target_table, target_id, data)
  values (
    auth.uid(),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    row_id,
    jsonb_build_object(
      'old', case when tg_op = 'INSERT' then null else to_jsonb(old) end,
      'new', case when tg_op = 'DELETE' then null else to_jsonb(new) end
    )
  );
  return null;
end
$$;
revoke all on function private.audit_row() from public, anon, authenticated;

create trigger audit_entitlements
  after insert or update or delete on public.entitlements
  for each row execute function private.audit_row();

create trigger audit_devices
  after update on public.devices
  for each row execute function private.audit_row();
