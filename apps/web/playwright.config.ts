import { defineConfig } from '@playwright/test'

// Pré-requisitos: `supabase start`, apps/web/.env.local e tools/.env preenchidos (veja docs/RODAR-LOCAL.md).
// E2E_PROD=1 testa o build de produção (next build + next start) em vez do next dev.
const prod = process.env.E2E_PROD === '1'

export default defineConfig({
  testDir: './test/e2e',
  timeout: 60_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  // pt-BR: o next-intl detecta o idioma do navegador e os testes procuram os textos em português.
  use: { baseURL: 'http://localhost:3000', locale: 'pt-BR', trace: 'retain-on-failure' },
  webServer: {
    command: prod ? 'pnpm build && pnpm start' : 'pnpm dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
})
