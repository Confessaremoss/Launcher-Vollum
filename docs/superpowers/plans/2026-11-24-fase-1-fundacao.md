# VELLUM — Fase 1 (Fundação) — Plano de Implementação

> **Para agentes executores:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para implementar este plano tarefa por tarefa. Os passos usam checkbox (`- [ ]`) para acompanhamento.

**Objetivo:** monorepo com tokens visuais, banco Supabase com RLS testado, login no site com MFA e CAPTCHA, e painel mínimo (conta, plano, dispositivos). Os planos são concedidos por script de admin, sem Stripe.

**Arquitetura:** monorepo pnpm. O Next.js 16 (`apps/web`) usa só a chave publishable e lê tudo pelo RLS. As permissões são checadas numa camada de acesso a dados (`server-only`), nunca no `proxy.ts`. O banco nega tudo por padrão: cada tabela tem grants explícitos, políticas e testes pgTAP por papel. Escritas privilegiadas (conceder plano) só acontecem com a chave secreta, fora do site.

**Stack:** Node 24 LTS, pnpm 11, TypeScript strict, Next.js 16.x (App Router, `proxy.ts`), React 19.x, Tailwind v4, next-intl, zod, @supabase/ssr + @supabase/supabase-js, Supabase CLI (Docker), pgTAP, Vitest, Playwright, otplib, gitleaks, GitHub Actions.

**Spec:** Claude Doc "VELLUM — Desenho Consolidado" (https://claude.ai/artifact/XcZbcsN846bXif9Zbe3vaA), seções 1 (Arquitetura), 2.B/2.C/2.D (Checklist) e 3, Fase 1 (Roadmap). Uma cópia exportada fica em `docs/superpowers/specs/2026-11-24-vellum-design.md`.

## Restrições globais

- Cores: só `#000000` (fundo), `#ECD3B5` (destaque) e `#E9E9E9` (texto), variando apenas a opacidade. Sem tema claro.
- Node `24.x` (`.nvmrc`), pnpm `>=11` (`packageManager` no `package.json` da raiz), `minimumReleaseAge: 1440` no `pnpm-workspace.yaml`, lockfile commitado e `--frozen-lockfile` no CI.
- Next.js na última 16.x estável. React com o patch para CVE-2025-55182 e CVE-2025-55183. `productionBrowserSourceMaps: false` e `poweredByHeader: false`.
- O site usa só `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`). `SUPABASE_SECRET_KEY` (`sb_secret_...`) existe só em `tools/` e no CI, nunca com prefixo `NEXT_PUBLIC_`. As chaves legadas `anon`/`service_role` (JWT `eyJ...`) não são usadas.
- No servidor, a identidade vem de `supabase.auth.getClaims()` (ou `getUser()`), nunca de `getSession()`, e nunca de `user_metadata`.
- O `proxy.ts` só faz três coisas: escolher o idioma, renovar o cookie de sessão (`updateSession`) e gerar o nonce do CSP. Ele não redireciona por permissão.
- Toda tabela em `public` tem RLS ligado e grants explícitos. Os privilégios padrão de `anon`/`authenticated` são revogados. Funções `SECURITY DEFINER` ficam só no schema `private`.
- A interface é em pt-BR (padrão), com `en` preparado. TypeScript strict, sem `any` explícito.
- Commits terminam com as linhas de atribuição da sessão.

## Foco de revisão

1. **Sessão aal1 de um usuário com MFA** chamando uma página do painel ou uma server action direto pela URL ou por POST. O esperado é ser mandado para o desafio MFA sem receber dado nenhum. Teste: Task 8 (`decideAccess`) e Task 9 (e2e `mfa-gate`).
2. **Direito de acesso vencido ou revogado** ainda aparecendo como plano ativo. O esperado é o plano cair para FREE no instante do vencimento. Teste: Task 2 (`resolvePlan`).
3. **Usuário chamando o PostgREST direto** para renomear o dispositivo de outra pessoa, desfazer uma revogação ou alterar `public_key`. O esperado é a recusa. Teste: Task 5 (pgTAP).
4. **Parâmetro `next` do login com URL externa** (`//evil.com`, `https://evil.com`, `/\evil.com`). O esperado é cair em `/painel`. Teste: Task 2 (`safeRedirect`).
5. **Login com e-mail inexistente vs. senha errada**, e cadastro com e-mail já usado. O esperado é a mesma mensagem e o mesmo status nos dois casos. Teste: Task 9 (e2e `auth-enumeration`).

---

## Estrutura de arquivos

```
VELLUM/
├─ package.json · pnpm-workspace.yaml · .nvmrc · .gitignore · .gitleaks.toml · tsconfig.base.json
├─ packages/ui/            src/tokens.ts, src/tokens.css, test/tokens.test.ts
├─ packages/contracts/     src/{auth,devices,plans,redirect}.ts, src/index.ts, test/*.test.ts
├─ supabase/               config.toml, seed.sql, migrations/*.sql, tests/database/*.test.sql
├─ tools/                  grant-plan.ts, scan-build.mjs, test/*.test.ts
├─ apps/web/               next.config.ts, src/proxy.ts, src/env.ts,
│                          src/lib/supabase/{server,browser,proxy}.ts,
│                          src/lib/auth/{access,dal}.ts, src/i18n/*, messages/{pt-BR,en}.json,
│                          src/app/[locale]/{page,precos,(auth)/*,painel/*},
│                          test/unit/*.test.ts, test/e2e/*.spec.ts
└─ .github/workflows/ci.yml
```

---

### Task 1: Monorepo e tokens visuais

**Arquivos:**
- Criar: `package.json`, `pnpm-workspace.yaml`, `.nvmrc`, `.gitignore`, `tsconfig.base.json`, `packages/ui/package.json`, `packages/ui/src/tokens.ts`, `packages/ui/src/tokens.css`
- Teste: `packages/ui/test/tokens.test.ts`

**Interfaces:**
- Produz: `colors = { black: '#000000', champagne: '#ECD3B5', silver: '#E9E9E9' } as const`, `type ColorName = keyof typeof colors`, `alpha(name: ColorName, opacity: number): string` (retorna `rgb(r g b / a)`). O `tokens.css` define `--vellum-black`, `--vellum-champagne` e `--vellum-silver` dentro de `@theme` (Tailwind v4).

- [ ] **Passo 1: Configurar o workspace.** `pnpm-workspace.yaml` com `packages: ['apps/*','packages/*','tools']` e `minimumReleaseAge: 1440`. Na raiz, os scripts `lint`, `typecheck`, `test` e `verify` (que roda os três), mais `"packageManager": "pnpm@11.x"`. No `.gitignore`: `node_modules`, `.next`, `.env*` exceto `.env.example`, `supabase/.temp`, `playwright-report`.
- [ ] **Passo 2: Escrever o teste que falha**

```ts
test('paleta tem exatamente as três cores do VELLUM', () => {
  expect(colors).toEqual({ black: '#000000', champagne: '#ECD3B5', silver: '#E9E9E9' })
})
test('alpha gera rgb com opacidade', () => {
  expect(alpha('champagne', 0.5)).toBe('rgb(236 211 181 / 0.5)')
})
test('alpha recusa opacidade fora de [0,1]', () => {
  expect(() => alpha('silver', 1.2)).toThrow()
})
test('tokens.css não declara nenhum hex fora da paleta', () => {
  const hexes = readFileSync('src/tokens.css', 'utf8').match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
  expect(new Set(hexes.map(h => h.toUpperCase()))).toEqual(new Set(['#000000', '#ECD3B5', '#E9E9E9']))
})
```

- [ ] **Passo 3: Rodar e ver falhar.** `pnpm --filter @vellum/ui test` → FAIL (módulo inexistente).
- [ ] **Passo 4: Implementar** `tokens.ts` e `tokens.css`.
- [ ] **Passo 5: Rodar e ver passar.** `pnpm --filter @vellum/ui test` → PASS (4 testes).
- [ ] **Passo 6: Commit.** `git init`, `git add -A` e `git commit -m "chore: monorepo e tokens visuais"`.

---

### Task 2: Contratos compartilhados (validação, plano e redirect)

**Arquivos:**
- Criar: `packages/contracts/src/{auth,devices,plans,redirect,index}.ts`
- Teste: `packages/contracts/test/{auth,plans,redirect}.test.ts`

**Interfaces:**
- Produz:
  - `SignUpInput`: zod `{ email: email, password: string min 10 max 128 }`
  - `SignInInput`: zod `{ email, password: string min 1 max 128 }`
  - `MfaCodeInput`: zod `{ code: /^\d{6}$/ }`
  - `DeviceRenameInput`: zod `{ deviceId: uuid, name: string trim min 1 max 40 }`
  - `DeviceIdInput`: zod `{ deviceId: uuid }`
  - `type PlanId = 'free'|'pro'|'studio'|'enterprise'` e `PLAN_RANK: Record<PlanId, number>` = `{free:0, pro:1, studio:2, enterprise:3}`
  - `type EntitlementRow = { product_id: string; product_kind: 'plan'|'addon'; starts_at: string; expires_at: string|null; revoked_at: string|null }`
  - `resolvePlan(rows: EntitlementRow[], now: Date): PlanId`
  - `activeAddons(rows: EntitlementRow[], now: Date): string[]`
  - `safeRedirect(next: string|null|undefined, fallback = '/painel'): string`

- [ ] **Passo 1: Escrever os testes que falham**

```ts
// plans.test.ts — now = 2026-12-01T00:00:00Z
resolvePlan([], now)                                                    // 'free'
resolvePlan([row('pro')], now)                                          // 'pro'
resolvePlan([row('pro'), row('studio')], now)                           // 'studio'
resolvePlan([row('studio', { expires_at: '2026-12-01T00:00:00Z' })], now) // 'free' (vence no instante exato)
resolvePlan([row('studio', { revoked_at: '2026-11-30T00:00:00Z' })], now) // 'free'
resolvePlan([row('pro', { starts_at: '2026-12-02T00:00:00Z' })], now)  // 'free' (ainda não começou)
resolvePlan([row('addon_sprites', { product_kind: 'addon' })], now)     // 'free'
resolvePlan([row('plano_inexistente')], now)                            // 'free' (id desconhecido é ignorado)
activeAddons([row('addon_sprites', { product_kind: 'addon' }), row('addon_x', { product_kind: 'addon', revoked_at: '2026-11-01T00:00:00Z' })], now) // ['addon_sprites']

// redirect.test.ts
safeRedirect('/painel/dispositivos')   // '/painel/dispositivos'
safeRedirect('//evil.com')             // '/painel'
safeRedirect('https://evil.com')       // '/painel'
safeRedirect('/\\evil.com')            // '/painel'
safeRedirect('/%2F%2Fevil.com')        // '/painel'
safeRedirect('javascript:alert(1)')    // '/painel'
safeRedirect(null)                     // '/painel'

// auth.test.ts
SignUpInput.safeParse({ email: 'a@b.co', password: '123456789' }).success   // false
MfaCodeInput.safeParse({ code: '12345a' }).success                          // false
DeviceRenameInput.safeParse({ deviceId: crypto.randomUUID(), name: 'x'.repeat(41) }).success // false
```

- [ ] **Passo 2: Rodar e ver falhar.** `pnpm --filter @vellum/contracts test` → FAIL.
- [ ] **Passo 3: Implementar.** O `safeRedirect` decodifica uma vez e aceita só caminhos que comecem com `/` seguido de algo que não seja `/` nem `\`. O resto cai no fallback. O vencimento usa `expires_at <= now` como vencido.
- [ ] **Passo 4: Rodar e ver passar.** → PASS.
- [ ] **Passo 5: Commit.** `feat(contracts): validação, resolução de plano e redirect seguro`

---

### Task 3: Supabase local, endurecimento base e `profiles`

**Arquivos:**
- Criar: `supabase/config.toml` (via `supabase init`, depois editado), `supabase/migrations/20261124000001_base.sql`, `supabase/migrations/20261124000002_profiles.sql`
- Teste: `supabase/tests/database/01_base.test.sql`, `supabase/tests/database/02_profiles.test.sql`

**Interfaces:**
- Produz: schema `private`, tabela `public.profiles(id uuid pk → auth.users on delete cascade, display_name text check 1..40, created_at timestamptz default now())`, trigger `private.handle_new_user()` (SECURITY DEFINER, `search_path = ''`) que cria o profile no insert de `auth.users`.
- Padrão de teste pgTAP, usado em todas as tasks de banco: como `postgres`, inserir usuários em `auth.users`, depois `set local role authenticated; set local request.jwt.claims = '{"sub":"<uuid>","role":"authenticated","aal":"aal1"}';`, e voltar com `reset role`.

- [ ] **Passo 1: Editar o `config.toml`.**
  - `[api] schemas = ["public"]`
  - `[auth] enable_signup = true`, `minimum_password_length = 10`, `password_requirements = "lower_upper_letters_digits"`
  - `[auth.email] enable_confirmations = true`
  - `[auth.mfa.totp] enroll_enabled = true`, `verify_enabled = true`
  - `[auth.captcha] enabled = false` localmente; staging e produção ligam com `provider = "turnstile"`.
- [ ] **Passo 2: Escrever os testes que falham.**
  - **`01_base`:**
    - `has_schema('private')`
    - `hasnt_extension('pg_graphql')`
    - nenhuma tabela de `public` com `relrowsecurity = false` (consulta `pg_class`)
    - `anon` sem `USAGE` em `private`
    - nenhuma função `prosecdef` em `public`
  - **`02_profiles`:**
    - inserir em `auth.users` cria 1 linha em `profiles`
    - o usuário A lê o próprio profile e vê 0 linhas de B
    - A faz `update display_name` no próprio profile
    - `update id` e `insert`/`delete` de A lançam `42501`
    - `anon` vê 0 linhas
- [ ] **Passo 3: Rodar e ver falhar.** `supabase start && supabase test db` → FAIL.
- [ ] **Passo 4: Implementar `base.sql`.**
  - `create schema private`, `revoke all on schema private from public, anon, authenticated`
  - `drop extension if exists pg_graphql`
  - `alter default privileges in schema public revoke all on tables from anon, authenticated` (o mesmo para functions e sequences)
- [ ] **Passo 5: Implementar `profiles.sql`.**
  - RLS ligado
  - `grant select, update(display_name) on profiles to authenticated`
  - políticas `select`/`update` com `using (id = (select auth.uid()))`
  - o trigger fica em `private`
- [ ] **Passo 6: Rodar e ver passar.** `supabase test db` → PASS.
- [ ] **Passo 7: Commit.** `feat(db): base endurecida e profiles com RLS`

---

### Task 4: `products`, `entitlements` e view do plano

**Arquivos:**
- Criar: `supabase/migrations/20261124000003_entitlements.sql`, `supabase/seed.sql`
- Teste: `supabase/tests/database/03_entitlements.test.sql`

**Interfaces:**
- Produz:
  - `public.products(id text pk, kind text check in ('plan','addon'), name text, rank int, active bool default true)`
  - seed: `free`/`pro`/`studio`/`enterprise`, kind `plan`, rank 0..3
  - `public.entitlements(id uuid pk default gen_random_uuid(), user_id uuid → auth.users on delete cascade, product_id text → products, source text check in ('admin','stripe'), starts_at timestamptz default now(), expires_at timestamptz null, revoked_at timestamptz null, created_at timestamptz default now())`
  - `public.my_entitlements` (view `with (security_invoker = true)`), com as colunas de `EntitlementRow` da Task 2: `product_id, product_kind, starts_at, expires_at, revoked_at`

- [ ] **Passo 1: Escrever o teste que falha.**
  - `anon` e `authenticated` leem só produtos com `active = true`.
  - A vê só os próprios entitlements, em `entitlements` e em `my_entitlements`.
  - `insert`/`update`/`delete` de `authenticated` em `entitlements` lançam `42501`.
  - `anon` lê 0 linhas de `entitlements`.
- [ ] **Passo 2: Rodar e ver falhar.** → FAIL.
- [ ] **Passo 3: Implementar.** Grants: `select` em `products` para `anon` e `authenticated`, com política `active`; `select` em `entitlements` para `authenticated`, com política de dono; nenhuma escrita para esses papéis. A view ganha `grant select to authenticated`.
- [ ] **Passo 4: Rodar e ver passar.** → PASS.
- [ ] **Passo 5: Commit.** `feat(db): catálogo e direitos de acesso`

---

### Task 5: `devices`

**Arquivos:**
- Criar: `supabase/migrations/20261124000004_devices.sql`
- Teste: `supabase/tests/database/04_devices.test.sql`

**Interfaces:**
- Produz:
  - `public.devices(id uuid pk default gen_random_uuid(), user_id uuid → auth.users on delete cascade, name text check 1..40, public_key text not null, tpm_backed bool not null, created_at timestamptz default now(), last_seen_at timestamptz null, revoked_at timestamptz null)`
  - trigger `private.devices_guard()`, BEFORE UPDATE
  - na Fase 1 os dispositivos só nascem pelo seed ou pelo backend; a criação pelo Launcher é da Fase 2

- [ ] **Passo 1: Escrever o teste que falha.**
  - A lê os próprios dispositivos e 0 de B.
  - A renomeia o próprio.
  - A revoga o próprio (`revoked_at = now()`).
  - A tenta `revoked_at = null` num dispositivo revogado → exceção `P0001`.
  - A tenta renomear o de B → 0 linhas afetadas.
  - A tenta `update public_key`, `user_id` ou `tpm_backed` → `42501`.
  - A tenta `insert`/`delete` → `42501`.
  - A renomeia um dispositivo revogado → `P0001`.
- [ ] **Passo 2: Rodar e ver falhar.** → FAIL.
- [ ] **Passo 3: Implementar.** `grant select, update(name, revoked_at) to authenticated`, mais políticas `select`/`update` de dono. O guard recusa desfazer a revogação e recusa qualquer mudança num dispositivo já revogado.
- [ ] **Passo 4: Rodar e ver passar.** → PASS.
- [ ] **Passo 5: Commit.** `feat(db): dispositivos com renomear e revogar`

---

### Task 6: `audit_log` só de inserção

**Arquivos:**
- Criar: `supabase/migrations/20261124000005_audit.sql`
- Teste: `supabase/tests/database/05_audit.test.sql`

**Interfaces:**
- Produz: `public.audit_log(id bigint generated always as identity pk, at timestamptz default now(), actor uuid null, action text, target_table text, target_id text, data jsonb)` e o trigger `private.audit_row()` (SECURITY DEFINER), ligado a `insert`/`update`/`delete` em `entitlements` e a `update` em `devices`. O `actor` vem de `auth.uid()`; é `null` quando a ação usa a chave secreta.

- [ ] **Passo 1: Escrever o teste que falha.**
  - Renomear um dispositivo gera 1 linha `devices.update` com `actor = A`.
  - Um insert em `entitlements` feito como `postgres` gera 1 linha `entitlements.insert`.
  - `authenticated` e `anon` leem 0 linhas.
  - `update`/`delete` em `audit_log` lançam `42501` para `authenticated` e para `service_role`.
- [ ] **Passo 2: Rodar e ver falhar.** → FAIL.
- [ ] **Passo 3: Implementar.** RLS ligado sem políticas. `revoke all on audit_log from anon, authenticated, service_role` e `grant select, insert to service_role` (leitura para o futuro admin).
- [ ] **Passo 4: Rodar e ver passar.** → PASS.
- [ ] **Passo 5: Commit.** `feat(db): log de auditoria só de inserção`

---

### Task 7: Script de admin para conceder plano

**Arquivos:**
- Criar: `tools/package.json`, `tools/grant-plan.ts`, `tools/.env.example`
- Teste: `tools/test/grant-plan.test.ts` (integração contra o Supabase local)

**Interfaces:**
- Consome: as tabelas das Tasks 4 e 6.
- Produz: o CLI `pnpm --filter @vellum/tools grant-plan -- --email <e> --product <id> [--days <n>]`, que exporta `grantPlan(client: SupabaseClient, args: { email: string; productId: string; days?: number }): Promise<{ entitlementId: string }>`. Ele lê `SUPABASE_URL` e `SUPABASE_SECRET_KEY` do `tools/.env`.

- [ ] **Passo 1: Escrever o teste que falha.**
  - Concede `pro` a um usuário criado pelo `auth.admin.createUser` → existe uma linha `source = 'admin'` com `expires_at = null`.
  - Com `days: 30`, `expires_at` fica ≈ agora + 30d, com tolerância de 1 min.
  - Um e-mail inexistente lança `Error('usuario_nao_encontrado')`.
  - Um produto inexistente lança `Error('produto_invalido')`.
  - Depois da concessão existe 1 linha em `audit_log` com `action = 'entitlements.insert'`.
- [ ] **Passo 2: Rodar e ver falhar.** `pnpm --filter @vellum/tools test` → FAIL.
- [ ] **Passo 3: Implementar.** O usuário é encontrado com `auth.admin.listUsers` filtrando pelo e-mail. O script recusa rodar se a chave não começar com `sb_secret_`.
- [ ] **Passo 4: Rodar e ver passar.** → PASS.
- [ ] **Passo 5: Commit.** `feat(tools): concessão de plano por script de admin`

---

### Task 8: App web: base, segurança e camada de acesso

**Arquivos:**
- Criar:
  - `apps/web/` com Next 16 (`--ts --app --src-dir --tailwind`, sem ESLint do template se conflitar)
  - `src/env.ts`
  - `src/lib/supabase/{server,browser,proxy}.ts`
  - `src/lib/auth/{access,dal}.ts`
  - `src/proxy.ts`
  - `src/i18n/{routing,request}.ts`
  - `messages/{pt-BR,en}.json`
  - `next.config.ts`
  - `src/app/[locale]/layout.tsx` e `src/app/[locale]/page.tsx` (landing placeholder)
  - `src/app/[locale]/precos/page.tsx`
- Teste: `test/unit/env.test.ts`, `test/unit/access.test.ts`, `test/e2e/headers.spec.ts`, `playwright.config.ts`

**Interfaces:**
- Consome: `@vellum/ui` (o `tokens.css` é importado no CSS global) e `@vellum/contracts`.
- Produz:
  - `parseEnv(raw: Record<string,string|undefined>): Env`
    - lança erro se a URL for inválida ou se a chave publishable não começar com `sb_publishable_`;
    - lança erro se `SUPABASE_SECRET_KEY` existir;
    - lança erro se `NODE_ENV === 'production'` e faltar `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
  - `createServerSupabase(): Promise<SupabaseClient>` (em `server.ts`, com `import 'server-only'`)
  - `type Viewer = { id: string; email: string; aal: 'aal1'|'aal2'; mfaEnrolled: boolean }`
  - `decideAccess(input: { claims: { sub: string; email?: string; aal?: string } | null; nextLevel: 'aal1'|'aal2'|null }): { kind: 'anon' } | { kind: 'needs_mfa' } | { kind: 'ok'; viewer: Viewer }` (função pura em `access.ts`)
  - `getViewer(): Promise<Viewer|null>` e `requireViewer(): Promise<Viewer>` em `dal.ts` (`server-only`). `requireViewer` redireciona para `/login?next=…` quando `anon` e para `/mfa` quando `needs_mfa`.
- O `proxy.ts` compõe o middleware do next-intl (`locales: ['pt-BR','en']`, `defaultLocale: 'pt-BR'`, `localePrefix: 'as-needed'`) com `updateSession` e gera o nonce do CSP no header `x-nonce`.

- [ ] **Passo 1: Escrever os testes unitários que falham.**

```ts
decideAccess({ claims: null, nextLevel: null })                                          // { kind: 'anon' }
decideAccess({ claims: { sub: U, email: E, aal: 'aal1' }, nextLevel: 'aal2' })          // { kind: 'needs_mfa' }
decideAccess({ claims: { sub: U, email: E, aal: 'aal1' }, nextLevel: 'aal1' })          // ok, aal1, mfaEnrolled false
decideAccess({ claims: { sub: U, email: E, aal: 'aal2' }, nextLevel: 'aal2' })          // ok, aal2, mfaEnrolled true
decideAccess({ claims: { sub: U, email: E }, nextLevel: 'aal2' })                       // { kind: 'needs_mfa' } (aal ausente = aal1)
parseEnv({ ...valid, SUPABASE_SECRET_KEY: 'sb_secret_x' })                             // throws
parseEnv({ ...valid, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'eyJhbGci...' })            // throws
parseEnv({ ...valid, NODE_ENV: 'production', NEXT_PUBLIC_TURNSTILE_SITE_KEY: undefined }) // throws
```

- [ ] **Passo 2: Escrever o e2e de headers que falha.** `GET /` responde com:
  - `content-security-policy` contendo `script-src 'self' 'nonce-`, `frame-ancestors 'none'` e `https://challenges.cloudflare.com` (em `script-src` e `frame-src`), sem `'unsafe-inline'` em `script-src`
  - `x-content-type-options: nosniff`
  - `referrer-policy: strict-origin-when-cross-origin`
  - nenhum header `x-powered-by`
  - em `next start`, `strict-transport-security: max-age=63072000; includeSubDomains; preload`
  - `GET /_next/static/**/*.map` → 404
- [ ] **Passo 3: Rodar e ver falhar.** `pnpm --filter web test` e `pnpm --filter web e2e headers` → FAIL.
- [ ] **Passo 4: Implementar.**
  - O cliente do servidor segue o padrão oficial do `@supabase/ssr` (`getAll`/`setAll` com try/catch em Server Components).
  - `getViewer` chama `getClaims()` e depois `mfa.getAuthenticatorAssuranceLevel()` e delega a decisão a `decideAccess`.
  - A página `precos` lê `products` com o cliente do servidor.
  - O layout usa só os tokens.
- [ ] **Passo 5: Rodar e ver passar.** → PASS.
- [ ] **Passo 6: Commit.** `feat(web): base Next 16, headers de segurança e camada de acesso`

---

### Task 9: Cadastro, login e MFA

**Arquivos:**
- Criar:
  - `src/app/[locale]/(auth)/{login,cadastro,mfa,mfa/ativar}/page.tsx`
  - `src/app/[locale]/(auth)/actions.ts`
  - `src/app/auth/confirm/route.ts`
  - `src/components/Turnstile.tsx`
- Teste: `test/e2e/{signup-login,mfa-gate,auth-enumeration}.spec.ts`, `test/e2e/helpers/{mailpit,totp}.ts`

**Interfaces:**
- Consome: `SignUpInput`, `SignInInput`, `MfaCodeInput` e `safeRedirect` (Task 2); `createServerSupabase` e `requireViewer` (Task 8).
- Produz as server actions:
  - `signUp(form: FormData): Promise<{ ok: true }>`: sempre "verifique seu e-mail", exista o e-mail ou não.
  - `signIn(form: FormData): Promise<{ error: 'credenciais_invalidas' } | never>`: redireciona para `safeRedirect(next)` ou para `/mfa`.
  - `signOut(): Promise<never>`
  - `startMfaEnroll(): Promise<{ factorId: string; qrSvg: string; secret: string }>`: exige viewer aal1+.
  - `confirmMfaEnroll(form): Promise<{ error: 'codigo_invalido' } | never>`
  - `verifyMfa(form): Promise<{ error: 'codigo_invalido' } | never>`
- Rota `GET /auth/confirm?token_hash&type&next` com `verifyOtp`, redirecionando por `safeRedirect`.
- O Turnstile só é renderizado quando `NEXT_PUBLIC_TURNSTILE_SITE_KEY` existe. O token vai em `options.captchaToken`.

- [ ] **Passo 1: Escrever os e2e que falham** (Supabase local + `next dev`; e-mail lido no Mailpit em `http://127.0.0.1:54324`; TOTP gerado com otplib a partir do `secret`).
  - **`signup-login`:**
    - cadastrar, abrir o link do e-mail e chegar a `/painel`
    - sair, entrar de novo e chegar a `/painel`
    - `next=//evil.com` → termina em `/painel`
  - **`mfa-gate`:**
    - ativar o TOTP e sair
    - entrar com a senha → URL `/mfa`
    - `GET /painel` direto → redireciona para `/mfa`, e o HTML não contém o e-mail do usuário
    - um POST na server action de renomear dispositivo nessa sessão aal1 → nada muda no banco (conferido com a chave secreta)
    - informar o código → `/painel`
  - **`auth-enumeration`:**
    - login com e-mail inexistente e com senha errada → mesmo texto e mesmo status HTTP
    - cadastro com e-mail já existente → mesma tela de "verifique seu e-mail"
- [ ] **Passo 2: Rodar e ver falhar.** `pnpm --filter web e2e` → FAIL.
- [ ] **Passo 3: Implementar.** Cada action valida com zod antes de chamar o Supabase. Erros do Supabase nunca vão crus para a UI: são mapeados para os códigos acima. As mensagens ficam em `messages/pt-BR.json`.
- [ ] **Passo 4: Rodar e ver passar.** → PASS.
- [ ] **Passo 5: Commit.** `feat(web): cadastro, login, confirmação e MFA TOTP`

---

### Task 10: Painel mínimo (conta, plano, dispositivos)

**Arquivos:**
- Criar:
  - `src/app/[locale]/painel/{layout,page}.tsx`
  - `src/app/[locale]/painel/conta/page.tsx`
  - `src/app/[locale]/painel/dispositivos/{page.tsx,actions.ts}`
  - `supabase/seed.sql` (acrescentar o usuário de teste `dev@vellum.local` com 2 dispositivos, só para uso local)
- Teste: `test/e2e/painel.spec.ts`

**Interfaces:**
- Consome: `requireViewer`, `resolvePlan`, `activeAddons`, `DeviceRenameInput`, `DeviceIdInput`, `my_entitlements` e `devices`.
- Produz: `renameDevice(form): Promise<{ error?: 'invalido' }>` e `revokeDevice(form): Promise<{ error?: 'invalido' }>`. As duas chamam `requireViewer()` primeiro e escrevem com o cliente do usuário (o RLS decide).

- [ ] **Passo 1: Escrever o e2e que falha.**
  - Um usuário novo vê o plano "FREE".
  - Depois de `grantPlan(pro)` e um reload, vê "PRO".
  - Com `grantPlan(studio, days: 0)`, já vencido, continua vendo "PRO".
  - A conta mostra o e-mail e o estado do MFA.
  - Dispositivos: renomear o seed para "Estúdio" aparece na lista; revogar mostra "Revogado" e some o botão de renomear.
  - Renomear com 41 caracteres mostra erro e não altera nada.
  - Um POST forjado com o `deviceId` de outro usuário não altera nada.
- [ ] **Passo 2: Rodar e ver falhar.** → FAIL.
- [ ] **Passo 3: Implementar.** As páginas são Server Components que leem pela camada de acesso. As actions usam `revalidatePath`.
- [ ] **Passo 4: Rodar e ver passar.** → PASS.
- [ ] **Passo 5: Commit.** `feat(web): painel com conta, plano e dispositivos`

---

### Task 11: CI e varredura de segredos nos artefatos

**Arquivos:**
- Criar: `tools/scan-build.mjs`, `.gitleaks.toml`, `.github/workflows/ci.yml`
- Teste: `tools/test/scan-build.test.ts`, com as fixtures `tools/test/fixtures/{limpo,sujo}/`

**Interfaces:**
- Produz:
  - `scanDir(dir: string): Promise<Finding[]>`, onde `Finding = { file: string; rule: 'sb_secret'|'stripe_live'|'private_key'|'jwt'|'source_map'|'premium_marker' }`
  - o CLI `node tools/scan-build.mjs <dir>...`, que sai com 1 se houver qualquer finding

- [ ] **Passo 1: Escrever o teste que falha.**
  - A fixture `limpo` → `[]`.
  - A fixture `sujo` contém um arquivo para cada caso: `sb_secret_abcdefghijkl`, `sk_live_abcdefghijkl`, `-----BEGIN PRIVATE KEY-----`, um JWT `eyJ…`, um `app.js.map` e `VELLUM_PREMIUM_TEMPLATE`.
  - O resultado é exatamente essas 6 regras.
- [ ] **Passo 2: Rodar e ver falhar.** → FAIL.
- [ ] **Passo 3: Implementar** `scanDir`, com as regras de regex e a extensão `.map`.
- [ ] **Passo 4: Escrever o `ci.yml`.** Gatilho em push e PR. Etapas:
  - checkout com `fetch-depth: 0` e gitleaks
  - `pnpm install --frozen-lockfile`
  - `pnpm verify`
  - `supabase/setup-cli`, `supabase start` e `supabase test db`
  - `pnpm --filter @vellum/tools test`
  - `pnpm --filter web build`, depois `node tools/scan-build.mjs apps/web/.next/static apps/web/public`
  - `pnpm --filter web e2e`
  Nenhum segredo real no CI: as chaves vêm do `supabase status -o env` local.
- [ ] **Passo 5: Rodar localmente e ver passar.** `pnpm verify` e `node tools/scan-build.mjs apps/web/.next/static apps/web/public` → sai com 0.
- [ ] **Passo 6: Commit.** `ci: pipeline com testes, gitleaks e varredura de artefatos`

---

### Task 12: Ambientes remotos (ações do Gabriel)

Esta task não tem código. Ela cria contas e custos, então só você pode fazer.

- [ ] Criar os projetos Supabase `vellum-staging` e `vellum-prod`, em regiões iguais e próximas do público.
- [ ] Desativar as chaves legadas `anon`/`service_role` nos dois e usar só publishable e secret.
- [ ] Em Auth: ligar a confirmação de e-mail, o MFA TOTP e o CAPTCHA Turnstile (site key e secret da Cloudflare). Configurar a URL do site e os redirects.
- [ ] Ativar passkey ou chave física no GitHub, no Supabase e na Cloudflare.
- [ ] `supabase link` em cada projeto, depois `supabase db push`. Rodar `supabase test db --linked` no staging.
- [ ] Criar o repositório **privado** e ligar o CI. Se o repositório for de uma **organização** no GitHub, o gitleaks-action exige `GITLEAKS_LICENSE` (grátis para conta pessoal).
- [ ] **Limites de taxa do Auth:** login, cadastro e MFA são chamados pelo servidor Next, então o Supabase vê o IP do servidor, não o da pessoa. Antes de abrir ao público: confirmar como o projeto trata o IP do cliente, ajustar `[auth.rate_limit]` e pôr limite por IP na borda (WAF da hospedagem). Sem isso, um atacante esgota o limite para todos.
- [ ] Fixar as GitHub Actions por SHA de commit (hoje estão por tag).

---

## Fora desta fase (YAGNI)

`launcher_sessions`, `/connect`, API do Launcher e tickets (Fase 2). `projects`/`presets` (Fase 7). Stripe e `stripe_events` (Fase 7). App de admin (Fase 7). Hospedagem do site em produção, que será decidida antes do deploy.

---

## Execução (2026-11-24): desvios do plano e decisões

Implementado em 2026-11-24. Revisão independente feita depois da implementação; os achados abaixo foram corrigidos.

**Decisões tomadas na execução**
- **Testes unitários com `node:test`** (Node 24 roda TypeScript direto), não Vitest: uma dependência a menos e roda sem instalar nada.
- **MFA exigido também no RLS** (migration `…006_mfa_rls.sql`, teste `07_mfa`): quem tem fator verificado só vê e altera os próprios dados com sessão aal2, mesmo chamando a API do Supabase direto. Para isso `authenticated` tem `USAGE` no schema `private`, mas só executa `private.mfa_ok()` (teste `08_functions`).
- **Catálogo de produtos na migration** (vale em todos os ambientes), não no seed. Usuário de desenvolvimento por `tools/src/seed-dev.ts` (API admin), não por SQL em `auth.users`.
- **Produto desativado continua visível para quem já o possui** (o plano antigo não some do painel).
- **Senha do cadastro** exige minúscula, maiúscula e dígito, espelhando `password_requirements` do Supabase.
- **Ativação de MFA em `/painel/seguranca`** (precisa de login), desafio em `/mfa`.
- Caminhos: env em `src/lib/security/env.ts`, actions em `src/lib/auth/actions.ts` e `src/lib/devices/actions.ts`; sem cliente Supabase de navegador (tudo por server action).
- `parseEnv` trata build de produção em `localhost` como local (sem exigir https/Turnstile).
- `tools/local-env.mjs` gera `apps/web/.env.local` e `tools/.env` a partir de `supabase status`, achando as chaves pelo formato.

**Corrigido depois da revisão**
- O site decidia "tem MFA?" pelos fatores guardados no cookie (o cliente controla). Agora vem de `getUser()` (servidor) e, no login, da resposta do servidor.
- O layout do painel redirecionava antes da página e perdia o `next`. Agora só as páginas redirecionam.
- E2E rodavam com navegador em inglês; agora `locale: 'pt-BR'`. O teste de MFA agora reenvia de verdade uma server action gravada numa sessão aal2 dentro da sessão aal1, e confere o redirect sem seguir.
- Funções novas nasciam executáveis por PUBLIC (o revoke por schema não pega o padrão global). Corrigido com revoke global e teste.
- A chave secreta conseguia forjar linha no `audit_log`; agora só os triggers inserem.
- Turnstile com renderização explícita e reset a cada tentativa (o token vale uma vez; antes quebrava na 2ª tentativa e na navegação pelo cliente).
- `/auth/confirm` só consome o token no POST (scanners de e-mail não queimam o link) e só aceita tipos de confirmação de e-mail.
- `safeRedirect` resolve `..`/`.` como o navegador; `.env` com linha vazia não derruba o boot; `upgrade-insecure-requests` só com site em https; cadastro repetido não revela conta pendente; proxy renova a sessão antes do roteamento de idioma.

**O que só roda no PC (sem rede neste ambiente)**: `pnpm install`, `tsc` do site e das ferramentas, `next build`, `supabase test db` com pgTAP real e os e2e. Aqui o banco foi validado num Postgres 16 com stub do Supabase e shim de pgTAP.

---

## Mudança de rumo (2026-11-24): a Fase 1 vira Launcher

Pedido do Gabriel: "tem que ser um launcher". Decisões:

- **Login dentro do Launcher, falando com uma API própria** (`packages/launcher-api` publicada pela Edge Function `launcher-api`). Mantém o D3: o app nunca recebe token do Supabase.
  - Login com senha + MFA, sessão opaca de 15 min e refresh de 30 dias com rotação.
  - Chave do dispositivo no TPM assina login/refresh; chave de sessão efêmera assina cada requisição (anti-replay por nonce, janela de 60s).
  - Limite de tentativas por e-mail (5/15 min) e IP (30/15 min) no próprio banco, já que o Supabase só vê o IP da função.
  - Ativar MFA pede a senha de novo e derruba as outras sessões.
- **Site mínimo:** landing, planos, cadastro, confirmação de e-mail (sem sessão no site) e download. Saíram painel, login e MFA do site.
- **Aproveitado da Fase 1:** banco, RLS (inclusive aal2 para quem tem MFA), auditoria, catálogo, ferramentas, tokens, contratos.
- **Novo no banco:** `launcher_sessions`, `launcher_pending`, `launcher_nonces`, `launcher_login_attempts` (só service_role), unique `(user_id, public_key)` em `devices`, trigger que derruba as sessões ao revogar o dispositivo, RPCs `launcher_bump_pending` e `launcher_purge_expired` (só service_role).
- **Instalador:** job `launcher` no CI (windows-latest) roda `cargo test` e gera `.msi` + `.exe`. `VELLUM_API_URL` (secret) define o servidor; sem ele, aponta para o Supabase local.

**Não testado neste ambiente (sem rede):** compilação Rust/Tauri (a API NCrypt do crate `windows` 0.61 pode pedir ajuste de assinatura nas chamadas), Edge Function em Deno, build do Next e e2e. O núcleo da API (14 testes), o banco (10 arquivos pgTAP) e o formato de assinatura (vetor fixo compartilhado TS/Rust) foram testados aqui.

### Revisão da mudança de rumo (2026-11-24, noite): login pelo navegador

O Gabriel escolheu **login pelo navegador** e **site para conta e compras**. Substitui o login por senha dentro do Launcher (a versão anterior ficou no branch `launcher-login-no-app`):

- **Conexão:** o Launcher chama `/v1/connect/start` (assinado pela chave do TPM) e recebe um código curto `XXXX-XXXX` + um código de dispositivo (só o hash vai para o banco). Abre o site em `/connect?code=…`; a pessoa entra (com MFA, se ativo), confere computador, chave e IP do pedido, e aprova. O Launcher consulta `/v1/connect/poll` a cada 3 s e recebe a sessão. Pedido vale 10 min, uma vez, e só para a chave que pediu. Limite de 10 pedidos por IP a cada 15 min.
- **Aprovação exige aal2** para quem tem MFA, checado na API com o JWT do site (getUser no Supabase Auth).
- **Saíram do Launcher:** senha, desafio MFA e ativação de MFA (agora só no site). Saíram do banco `launcher_pending` e `launcher_login_attempts`; entrou `launcher_connect_requests`.
- **Site voltou** a ter login, MFA, painel (plano, segurança, revogar dispositivo perdido) e ganhou `/connect`. Mantém download.
- **Launcher:** Dashboard (plano, add-ons, este PC, projetos recentes, novidades), abas do estúdio visíveis e bloqueadas (Gun Animator, Texture & Shader Lab, Meta & Inventory, Cloud Vault), Conta (status e "gerenciar no site") e Dispositivos. O núcleo Rust só abre páginas do próprio site (`VELLUM_SITE_URL`).
- Reconectar o mesmo PC derruba a sessão anterior dele (uma sessão por dispositivo).

### Correções da revisão de segurança do login pelo navegador (2026-11-25)

- **Phishing de device code (importante):** um link `/connect?code=…` mandado por golpista era aprovado com um clique. Agora o Launcher abre um servidorzinho em `127.0.0.1:<porta aleatória>`; depois de aprovar, o site manda o navegador para `http://127.0.0.1:<porta>/callback?token=…` (token de uso único, só o hash no banco). Sem esse token a API não entrega a sessão. Num link de golpe, o token cai no PC da vítima e o golpista nunca o recebe. Tela de aprovação: nome e TPM aparecem como "informados pelo computador", IP mascarado, aviso explícito.
- **Limites atômicos:** criar pedido (10 por IP e 5 por chave a cada 15 min) e consumir pedido (dispositivo + sessão numa transação) viram RPCs (`launcher_create_connect`, `launcher_consume_connect`, migration `…009…`, teste `11`).
- **IP do cliente:** lido do fim do `x-forwarded-for`, com `LAUNCHER_TRUSTED_PROXY_HOPS` (padrão 0). **Calibrar em staging** antes de abrir ao público.
- **Site:** 10 códigos errados em 10 min bloqueiam a pessoa por um tempo; aprovação vale 2 min a partir da decisão.
- **Sessões:** quem ativa MFA depois de conectar sem MFA precisa conectar de novo; renovação serializada no Launcher (não desloga por duas renovações simultâneas).
- **Launcher:** só abre páginas do mesmo site (comparação de origem, não de texto); mostra o endereço se o navegador não abrir; continua tentando se a rede oscilar; faixa "MODO DE TESTE" quando o build aponta para servidores locais.
- **Ainda em aberto:** e-mail de "novo dispositivo conectado" (precisa de provedor de e-mail, Fase 7/8). Migrations 007/008 foram reescritas antes de qualquer ambiente remoto existir; a partir do primeiro `db push`, só migrations novas.
