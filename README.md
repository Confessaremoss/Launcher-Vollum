# VELLUM

Ecossistema SaaS para criadores de armas no FiveM. O produto é o **VELLUM Launcher** (app Windows: conta, plano, segurança, dispositivos e, nas próximas fases, o estúdio 3D/Lua). O site é mínimo: landing, cadastro, confirmação de e-mail e download.

- Desenho: `docs/superpowers/specs/2026-11-24-vellum-design.md`
- Plano da Fase 1: `docs/superpowers/plans/2026-11-24-fase-1-fundacao.md`
- Como rodar: `docs/RODAR-LOCAL.md`

| Pasta | O que é |
|---|---|
| `apps/launcher` | **VELLUM Launcher** (Tauri v2): núcleo Rust + interface React |
| `apps/web` | Site mínimo (Next.js 16): landing, cadastro, confirmação, download |
| `packages/launcher-api` | API do Launcher (núcleo testável) |
| `supabase/functions/launcher-api` | Edge Function que publica a API |
| `packages/ui` | Tokens visuais (#000000 · #ECD3B5 · #E9E9E9) |
| `packages/contracts` | Validação (zod), plano, redirect seguro, formato de assinatura |
| `supabase` | Migrations, RLS e testes pgTAP |
| `tools` | Concessão de plano, seed local, varredura de artefatos |
