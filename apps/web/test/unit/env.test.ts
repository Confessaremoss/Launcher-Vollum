import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseEnv } from '../../src/lib/security/env.ts'

const valid = {
  NODE_ENV: 'development',
  NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc123',
}

test('env válido em desenvolvimento', () => {
  const env = parseEnv(valid)
  assert.equal(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, 'sb_publishable_abc123')
  assert.equal(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY, undefined)
})
test('chave secreta no ambiente do site derruba o boot', () => {
  assert.throws(() => parseEnv({ ...valid, SUPABASE_SECRET_KEY: 'sb_secret_x' }), /SUPABASE_SECRET_KEY/)
  assert.throws(() => parseEnv({ ...valid, SUPABASE_SERVICE_ROLE_KEY: 'eyJ...' }), /SUPABASE_SERVICE_ROLE_KEY/)
})
test('qualquer NEXT_PUBLIC_ com cara de segredo derruba o boot', () => {
  assert.throws(() => parseEnv({ ...valid, NEXT_PUBLIC_QUALQUER: 'sb_secret_abc' }), /NEXT_PUBLIC_QUALQUER/)
  assert.throws(() => parseEnv({ ...valid, NEXT_PUBLIC_STRIPE: 'sk_live_abc' }), /NEXT_PUBLIC_STRIPE/)
})
test('chave legada (JWT) é recusada', () => {
  assert.throws(() => parseEnv({ ...valid, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'eyJhbGciOi.x.y' }))
})
test('URL inválida é recusada', () => {
  assert.throws(() => parseEnv({ ...valid, NEXT_PUBLIC_SUPABASE_URL: 'nao-url' }))
})
test('produção exige Turnstile e https', () => {
  const prod = { ...valid, NODE_ENV: 'production', NEXT_PUBLIC_SITE_URL: 'https://vellum.app', NEXT_PUBLIC_SUPABASE_URL: 'https://api.vellum.app' }
  assert.throws(() => parseEnv(prod), /TURNSTILE/)
  assert.throws(() => parseEnv({ ...prod, NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'k', NEXT_PUBLIC_SITE_URL: 'http://vellum.app' }), /https/)
  assert.doesNotThrow(() => parseEnv({ ...prod, NEXT_PUBLIC_TURNSTILE_SITE_KEY: '0x4AAA' }))
})

test('build de produção local (localhost) não exige https nem Turnstile', () => {
  assert.doesNotThrow(() => parseEnv({ ...valid, NODE_ENV: 'production' }))
  assert.doesNotThrow(() => parseEnv({ ...valid, NODE_ENV: 'production', NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3000' }))
})
test('produção num domínio real com Supabase local é recusada', () => {
  assert.throws(() => parseEnv({ ...valid, NODE_ENV: 'production', NEXT_PUBLIC_SITE_URL: 'https://vellum.app', NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'k' }), /https/)
})

test('variável vazia (como no .env.example) conta como ausente', () => {
  assert.equal(parseEnv({ ...valid, NEXT_PUBLIC_TURNSTILE_SITE_KEY: '' }).NEXT_PUBLIC_TURNSTILE_SITE_KEY, undefined)
})

test('link de download precisa ser https em produção', () => {
  const prod = { ...valid, NODE_ENV: 'production', NEXT_PUBLIC_SITE_URL: 'https://vellum.app', NEXT_PUBLIC_SUPABASE_URL: 'https://api.vellum.app', NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'k' }
  assert.throws(() => parseEnv({ ...prod, NEXT_PUBLIC_DOWNLOAD_URL: 'http://github.com/x.msi' }), /DOWNLOAD/)
  assert.doesNotThrow(() => parseEnv({ ...prod, NEXT_PUBLIC_DOWNLOAD_URL: 'https://github.com/x.msi' }))
})

test('na Vercel, sem NEXT_PUBLIC_SITE_URL, usa o domínio de produção do projeto', () => {
  const { NEXT_PUBLIC_SITE_URL: _omit, ...rest } = valid
  const env = parseEnv({ ...rest, VERCEL_PROJECT_PRODUCTION_URL: 'vellum-launcher.vercel.app' })
  assert.equal(env.NEXT_PUBLIC_SITE_URL, 'https://vellum-launcher.vercel.app')
})

test('staging (VELLUM_STAGE=staging) dispensa Turnstile, mas não https', () => {
  const stg = { ...valid, NODE_ENV: 'production', NEXT_PUBLIC_SITE_URL: 'https://vellum.vercel.app', NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', VELLUM_STAGE: 'staging' }
  assert.doesNotThrow(() => parseEnv(stg))
  assert.throws(() => parseEnv({ ...stg, NEXT_PUBLIC_SITE_URL: 'http://vellum.vercel.app' }), /https/)
  assert.throws(() => parseEnv({ ...stg, VELLUM_STAGE: 'production' }), /TURNSTILE/)
})
