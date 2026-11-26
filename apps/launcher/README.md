# VELLUM Launcher

App Windows (Tauri v2). Interface React em `src/`, núcleo Rust em `src-tauri/`.

- **Login pelo navegador:** o Launcher pede um código (assinado pela chave do dispositivo), abre o site em `/connect`, a pessoa aprova logada (com MFA, se ativo) e o Launcher recebe a sessão. A senha nunca passa pelo Launcher.
- Só o núcleo Rust fala com a rede e abre o navegador (só páginas do próprio site). A interface chama uma lista fechada de comandos (`src/api.ts`) e nunca vê token nem chave.
- **Chave do dispositivo:** P-256 não exportável no TPM ("Microsoft Platform Crypto Provider"). Sem TPM, usa o "Microsoft Software Key Storage Provider".
- **Refresh token:** fica no Gerenciador de Credenciais do Windows (DPAPI).
- **Chave de sessão:** nova a cada conexão/refresh, só em memória.
- Todas as requisições são assinadas no formato de `packages/contracts/src/signing.ts`, com o mesmo vetor de teste em `src-tauri/src/signing.rs`.

## Workspace 3D

O workspace separa Armas, Gun Animator, Roupas & EUP e Asset Explorer. Roupas & EUP e Asset Explorer continuam como “Em breve” até seus fluxos de leitura e gravação existirem.

O viewport oferece visualização sólida, aramada, por material/textura e de ossos quando o modelo contém rigging. A edição de vértices está disponível para GLB e glTF autocontido com posições compatíveis; clique ou arraste para selecionar, use os gizmos e Ctrl+Z/Ctrl+Y para desfazer/refazer. **Exportar GLB** salva as alterações da malha. O arquivo `.vellum` continua guardando as configurações de arma e projetos antigos permanecem compatíveis.

O Launcher ainda não importa nem grava `.ydr`, `.ytd` ou `.ycd`. O Asset Explorer não lê arquivos RPF, e a edição de vértices não é persistida dentro do `.vellum`.

## Rodar em desenvolvimento (Windows)

Pré-requisitos: Rust (`rustup`), Visual Studio Build Tools com "Desenvolvimento para desktop com C++" e WebView2 (já vem no Windows 11).

```powershell
supabase start
supabase functions serve launcher-api --env-file supabase/functions/.env --no-verify-jwt
pnpm --filter web dev            # o site, para aprovar o login em /connect
pnpm --filter launcher tauri dev
```

Sem `VELLUM_API_URL` e `VELLUM_SITE_URL`, o Launcher aponta para `http://127.0.0.1:54321/functions/v1/launcher-api` e `http://localhost:3000`.

## Gerar o instalador

`pnpm --filter launcher tauri build` gera `src-tauri/target/release/bundle/msi/*.msi` e `nsis/*.exe`. No GitHub, o workflow `launcher` gera os dois a cada push. Para builds de produção, defina `VELLUM_API_URL` e `VELLUM_SITE_URL` (https) na hora do build.
