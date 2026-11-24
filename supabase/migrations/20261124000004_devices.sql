-- VELLUM · dispositivos do Launcher
-- Na Fase 1 só são criados pelo backend/seed; o pareamento pelo Launcher chega na Fase 2.
-- O usuário pode renomear e revogar os seus. Revogação é definitiva (reconectar cria outro dispositivo).

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  public_key text not null,
  tpm_backed boolean not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);
create index devices_user_id_idx on public.devices (user_id);

alter table public.devices enable row level security;
revoke all on public.devices from anon, authenticated;
grant select on public.devices to authenticated;
grant update (name, revoked_at) on public.devices to authenticated;

create policy devices_select_own on public.devices
  for select to authenticated using (user_id = (select auth.uid()));
create policy devices_update_own on public.devices
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function private.devices_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.revoked_at is not null then
    raise exception 'dispositivo revogado' using errcode = 'P0001';
  end if;
  if new.revoked_at is not null then
    new.revoked_at := now();  -- a data vem do servidor, nunca do cliente
  end if;
  return new;
end
$$;
revoke all on function private.devices_guard() from public, anon, authenticated;

create trigger devices_guard
  before update on public.devices
  for each row execute function private.devices_guard();
