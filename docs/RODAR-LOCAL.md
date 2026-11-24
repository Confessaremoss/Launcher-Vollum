# Rodar o VELLUM no Windows

O produto é o **VELLUM Launcher** (app instalável). O site é mínimo: landing, cadastro, confirmação de e-mail e download.

## 1. Instalar uma vez

| Ferramenta | Para quê | Como |
|---|---|---|
| Node 24 LTS | tudo | https://nodejs.org (ou `winget install OpenJS.NodeJS.LTS`) |
| pnpm 11 | tudo | `corepack enable` e depois `corepack prepare pnpm@latest --activate` |
| Docker Desktop | Supabase local | https://docs.docker.com/desktop (deixe aberto) |
| Supabase CLI | banco, API do Launcher | `scoop install supabase` (ou `npm i -g supabase`) |
| Rust + Build Tools C++ | compilar o Launcher | https://rustup.rs e "Visual Studio Build Tools" → "Desenvolvimento para desktop com C++" |

Se não quiser instalar Rust: suba o projeto num repositório **privado** no GitHub. O workflow `ci` (job `launcher`) gera o instalador `.msi`/`.exe` e deixa para download em Actions → Artifacts.

## 2. Primeira vez (PowerShell, na pasta VELLUM)

```powershell
pnpm install
supabase start                    # 1ª vez demora (baixa as imagens)
node tools/local-env.mjs          # gera apps/web/.env.local, tools/.env e supabase/functions/.env
pnpm --filter @vellum/tools seed-dev   # cria dev@vellum.local (mostra a senha) e 2 dispositivos de exemplo
```

## 3. Subir a API do Launcher (deixe esse terminal aberto)

```powershell
supabase functions serve launcher-api --env-file supabase/functions/.env --no-verify-jwt
```

## 4. Abrir o Launcher

```powershell
pnpm --filter launcher tauri dev
```

Entre com `dev@vellum.local` e a senha do passo 2. Para testar plano pago:
`pnpm --filter @vellum/tools grant-plan -- --email dev@vellum.local --product pro`.

## 5. Conferir tudo

```powershell
pnpm verify                                   # tipos + testes unitários
supabase test db                              # 10 arquivos pgTAP (RLS, grants, MFA, sessões do Launcher...)
pnpm --filter @vellum/tools test              # integração das ferramentas
$env:LAUNCHER_API_URL="http://127.0.0.1:54321/functions/v1/launcher-api"; pnpm --filter @vellum/launcher-api test
cd apps/launcher/src-tauri; cargo test; cd ../../..   # formato de assinatura Rust = TypeScript
pnpm --filter web exec playwright install chromium
pnpm --filter web e2e                         # cadastro, confirmação, headers
```

Se algum passo falhar, mande a saída completa para o Claude.

## 6. Site (opcional)

```powershell
pnpm --filter web dev     # http://localhost:3000 — e-mails em http://127.0.0.1:54324 (Mailpit)
```
