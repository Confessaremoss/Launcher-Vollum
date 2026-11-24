-- Seed local. Vazio de propósito: o catálogo de produtos está na migration (vale para todos os ambientes)
-- e usuários de teste são criados pela API admin (`pnpm --filter @vellum/tools seed-dev`),
-- que gera senha e identidade corretamente em vez de inserir direto em auth.users.
select 1;
