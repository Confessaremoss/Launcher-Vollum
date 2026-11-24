# Rodar a Fase 1 no Windows

## 1. Instalar uma vez

| Ferramenta | Como |
|---|---|
| Node 24 LTS | https://nodejs.org (ou `winget install OpenJS.NodeJS.LTS`) |
| pnpm 11 | `corepack enable` e depois `corepack prepare pnpm@latest --activate` |
| Docker Desktop | https://docs.docker.com/desktop (precisa estar aberto para o Supabase local) |
| Supabase CLI | `scoop install supabase` (ou `npm i -g supabase`) |
| Git | `winget install Git.Git` |

## 2. Primeira vez no projeto (PowerShell, na pasta VELLUM)

```powershell
pnpm install                      # baixa as dependências (lockfile é criado aqui na 1ª vez)
supabase start                    # sobe o Supabase local no Docker (a 1ª vez demora)
node tools/local-env.mjs          # gera apps/web/.env.local e tools/.env com as chaves locais
pnpm --filter @vellum/tools seed-dev   # cria dev@vellum.local (mostra a senha) e 2 dispositivos
```

## 3. Conferir que está tudo certo

```powershell
pnpm verify                       # tipos + testes unitários de todos os pacotes
supabase test db                  # 8 arquivos pgTAP: RLS, grants, funções, MFA, auditoria
pnpm --filter @vellum/tools test  # inclui o teste de integração do grant-plan
pnpm --filter web exec playwright install chromium
pnpm --filter web e2e             # cadastro, MFA, enumeração, painel (sobe o next dev sozinho)
```

Se algum passo falhar, mande a saída completa para o Claude.

## 4. Usar

```powershell
pnpm --filter web dev             # http://localhost:3000
# e-mails de confirmação: http://127.0.0.1:54324 (Mailpit)
# banco: http://127.0.0.1:54323 (Studio)
pnpm --filter @vellum/tools grant-plan -- --email dev@vellum.local --product pro
```

## 5. Antes de publicar (build de produção local)

```powershell
pnpm --filter web build
node tools/scan-build.mjs apps/web/.next/static apps/web/public
$env:E2E_PROD="1"; pnpm --filter web e2e
```
