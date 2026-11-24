# VELLUM Launcher

App Windows (Tauri v2). Interface React em `src/`, núcleo Rust em `src-tauri/`.

- Só o núcleo Rust fala com a rede. A interface chama uma lista fechada de comandos (`src/api.ts`) e nunca vê token, senha guardada nem chave.
- **Chave do dispositivo:** P-256 não exportável no TPM ("Microsoft Platform Crypto Provider"). Sem TPM, usa o "Microsoft Software Key Storage Provider".
- **Refresh token:** fica no Gerenciador de Credenciais do Windows (DPAPI).
- **Chave de sessão:** nova a cada login/refresh, só em memória.
- Todas as requisições são assinadas no formato de `packages/contracts/src/signing.ts`, com o mesmo vetor de teste em `src-tauri/src/signing.rs`.

## Rodar em desenvolvimento (Windows)

Pré-requisitos: Rust (`rustup`), Visual Studio Build Tools com "Desenvolvimento para desktop com C++" e WebView2 (já vem no Windows 11).

```powershell
supabase start
supabase functions serve launcher-api --env-file supabase/functions/.env --no-verify-jwt
pnpm --filter launcher tauri dev
```

Sem `VELLUM_API_URL`, o Launcher aponta para `http://127.0.0.1:54321/functions/v1/launcher-api`.

## Gerar o instalador

`pnpm --filter launcher tauri build` gera `src-tauri/target/release/bundle/msi/*.msi` e `nsis/*.exe`. No GitHub, o workflow `launcher` gera os dois a cada push. Para builds de produção, defina `VELLUM_API_URL` (https) na hora do build.
