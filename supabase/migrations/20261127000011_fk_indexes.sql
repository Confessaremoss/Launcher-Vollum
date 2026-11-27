-- VELLUM · índices para as chaves estrangeiras apontadas pelo advisor do Supabase
-- A migration é somente estrutural: não altera nem remove dados de produção.

create index if not exists entitlements_product_id_idx
  on public.entitlements (product_id);

create index if not exists launcher_connect_requests_user_id_idx
  on public.launcher_connect_requests (user_id);

create index if not exists licenses_created_by_idx
  on public.licenses (created_by);

create index if not exists licenses_product_id_idx
  on public.licenses (product_id);
