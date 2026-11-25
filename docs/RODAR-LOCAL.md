# Rodar o VELLUM no Windows

O produto é o **VELLUM Launcher** (app instalável). O site cuida da conta e das compras: cadastro, login com MFA, aprovar o Launcher (`/connect`), plano, segurança, revogar dispositivo perdido e download.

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

## 3. Subir a API do Launcher e o site (dois terminais, deixe abertos)

```powershell
supabase functions serve launcher-api --env-file supabase/functions/.env --no-verify-jwt
pnpm --filter web dev             # http://localhost:3000 — e-mails em http://127.0.0.1:54324 (Mailpit)
```

## 4. Abrir o Launcher

```powershell
pnpm --filter launcher tauri dev
```

Clique em **Entrar com o navegador**. O site abre em `/connect` com o código; entre com `dev@vellum.local` e a senha do passo 2, confira o código e aprove. O Launcher entra sozinho em alguns segundos. Para testar plano pago:
`pnpm --filter @vellum/tools grant-plan -- --email dev@vellum.local --product pro`.

## 5. Conferir tudo

```powershell
pnpm verify                                   # tipos + testes unitários
supabase test db                              # 10 arquivos pgTAP (RLS, grants, MFA, sessões do Launcher...)
pnpm --filter @vellum/tools test              # integração das ferramentas
$env:LAUNCHER_API_URL="http://127.0.0.1:54321/functions/v1/launcher-api"; pnpm --filter @vellum/launcher-api test
cd apps/launcher/src-tauri; cargo test; cd ../../..   # formato de assinatura Rust = TypeScript
pnpm --filter web exec playwright install chromium
pnpm --filter web e2e                         # cadastro, MFA, painel, aprovação do Launcher, headers
```

Se algum passo falhar, mande a saída completa para o Claude.

## 6. Gerar o instalador

```powershell
pnpm --filter launcher tauri build   # src-tauri/target/release/bundle/msi/*.msi e nsis/*.exe
```

Para produção, defina `VELLUM_API_URL` e `VELLUM_SITE_URL` (https) no build; sem eles o Launcher mostra a faixa **MODO DE TESTE** e aponta para os servidores locais.

Sem certificado de assinatura de código, o Windows mostra o aviso do SmartScreen ao instalar ("Mais informações" → "Executar assim mesmo"). Para vender, o instalador precisa ser assinado (Fase 8).

## 7. Antes de abrir ao público: calibrar o IP do cliente

O limite de pedidos de conexão usa o IP do `x-forwarded-for`, lido de trás para frente. No staging, faça um pedido com um IP falso:

```powershell
curl -X POST https://<projeto>.supabase.co/functions/v1/launcher-api/v1/connect/start -H "x-forwarded-for: 1.2.3.4"
```

e veja no banco (`launcher_connect_requests.requester_ip`) o que foi gravado. Se aparecer `1.2.3.4`, o cliente controla esse valor: suba `LAUNCHER_TRUSTED_PROXY_HOPS` até gravar o seu IP real.
