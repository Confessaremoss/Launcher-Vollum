import { test } from 'node:test'
import assert from 'node:assert/strict'
import { envFiles, pickLocalKeys } from '../local-env.mjs'

const status = {
  API_URL: 'http://127.0.0.1:54321',
  DB_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  PUBLISHABLE_KEY: 'sb_publishable_AAA',
  SECRET_KEY: 'sb_secret_BBB',
  ANON_KEY: 'eyJhbGciOi.legacy.anon',
}

test('acha as chaves pelo formato, não pelo nome da variável', () => {
  assert.deepEqual(pickLocalKeys(status), { url: 'http://127.0.0.1:54321', publishable: 'sb_publishable_AAA', secret: 'sb_secret_BBB' })
  assert.deepEqual(pickLocalKeys({ api_url: status.API_URL, 'Publishable key': 'sb_publishable_X', 'Secret key': 'sb_secret_Y' }),
    { url: 'http://127.0.0.1:54321', publishable: 'sb_publishable_X', secret: 'sb_secret_Y' })
})

test('sem chaves novas é erro claro (CLI antigo)', () => {
  assert.throws(() => pickLocalKeys({ API_URL: status.API_URL, ANON_KEY: 'eyJ' }), /atualize o Supabase CLI/)
})

test('a chave secreta vai só para tools/.env', () => {
  const files = envFiles({ url: 'http://127.0.0.1:54321', publishable: 'sb_publishable_A', secret: 'sb_secret_B' })
  assert.ok(!files.web.includes('sb_secret_'))
  assert.match(files.web, /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_A/)
  assert.match(files.tools, /SUPABASE_SECRET_KEY=sb_secret_B/)
})

test('a Edge Function local recebe a chave secreta e o endereço do site', () => {
  const files = envFiles({ url: 'http://127.0.0.1:54321', publishable: 'sb_publishable_A', secret: 'sb_secret_B' })
  assert.match(files.functions, /VELLUM_SECRET_KEY=sb_secret_B/)
  assert.match(files.functions, /VELLUM_SITE_URL=http:\/\/localhost:3000/)
  assert.doesNotMatch(files.functions, /PENDING|PEPPER|PUBLISHABLE/)
})
