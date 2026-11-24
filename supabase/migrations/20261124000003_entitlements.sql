-- VELLUM · catálogo de produtos e direitos de acesso (entitlements)
-- Direitos de acesso só são gravados pelo backend (chave secreta). O usuário só lê os seus.

create table public.products (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{1,39}$'),
  kind text not null check (kind in ('plan', 'addon')),
  name text not null check (char_length(name) between 1 and 80),
  rank int not null default 0,
  active boolean not null default true
);

-- Catálogo base (dado de referência, existe em todos os ambientes).
insert into public.products (id, kind, name, rank) values
  ('free', 'plan', 'FREE', 0),
  ('pro', 'plan', 'PRO', 1),
  ('studio', 'plan', 'STUDIO', 2),
  ('enterprise', 'plan', 'ENTERPRISE', 3);

create table public.entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id text not null references public.products (id),
  source text not null check (source in ('admin', 'stripe')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at is null or expires_at >= starts_at)
);
create index entitlements_user_id_idx on public.entitlements (user_id);

alter table public.products enable row level security;
alter table public.entitlements enable row level security;

revoke all on public.products, public.entitlements from anon, authenticated;
grant select on public.products to anon, authenticated;
grant select on public.entitlements to authenticated;

create policy products_select_active on public.products
  for select to anon using (active);
-- Produto desativado continua visível para quem já o possui (o plano antigo não some do painel).
create policy products_select_active_or_owned on public.products
  for select to authenticated using (
    active or exists (
      select 1 from public.entitlements e
      where e.product_id = products.id and e.user_id = (select auth.uid())
    )
  );
create policy entitlements_select_own on public.entitlements
  for select to authenticated using (user_id = (select auth.uid()));

-- Formato consumido por resolvePlan/activeAddons (@vellum/contracts).
create view public.my_entitlements with (security_invoker = true) as
  select e.product_id, p.kind as product_kind, e.starts_at, e.expires_at, e.revoked_at
  from public.entitlements e
  join public.products p on p.id = e.product_id
  where e.user_id = (select auth.uid());

revoke all on public.my_entitlements from anon, authenticated;
grant select on public.my_entitlements to authenticated;
