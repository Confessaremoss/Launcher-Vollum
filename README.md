# VELLUM

Ecossistema SaaS para criadores de armas no FiveM: **VELLUM Web** (site, conta, planos) e **VELLUM Launcher** (estúdio 3D/Lua para Windows).

- Desenho: `docs/superpowers/specs/2026-11-24-vellum-design.md`
- Plano da Fase 1: `docs/superpowers/plans/2026-11-24-fase-1-fundacao.md`
- Como rodar: `docs/RODAR-LOCAL.md`

| Pasta | O que é |
|---|---|
| `apps/web` | Next.js 16: site, login com MFA, painel |
| `packages/ui` | Tokens visuais (#000000 · #ECD3B5 · #E9E9E9) |
| `packages/contracts` | Validação (zod), resolução de plano, redirect seguro |
| `supabase` | Migrations, RLS e testes pgTAP |
| `tools` | Concessão de plano, seed local, varredura de artefatos |
