// Integração com a Edge Function de verdade (Supabase local). Roda só com LAUNCHER_API_URL definido, ex.:
//   supabase functions serve launcher-api --env-file supabase/functions/.env --no-verify-jwt
//   LAUNCHER_API_URL=http://127.0.0.1:54321/functions/v1/launcher-api pnpm --filter @vellum/launcher-api test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { buildRequest, newKey, type CallOpts } from './client.ts'

const toolsEnv = new URL('../../../tools/.env', import.meta.url)
if (existsSync(toolsEnv)) process.loadEnvFile(toolsEnv)
const base = process.env.LAUNCHER_API_URL
const enabled = Boolean(base && process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY)

async function call(path: string, o: CallOpts = {}) {
  const res = await fetch(await buildRequest(path, o, base))
  return { status: res.status, json: (await res.json()) as Record<string, any> }
}

test('fluxo completo contra a Edge Function', { skip: !enabled && 'sem LAUNCHER_API_URL' }, async () => {
  const { createAdminClient } = await import('@vellum/tools/admin-client')
  const admin = createAdminClient()
  const email = `launcher-${Date.now()}@test.dev`
  const password = 'Senha-Teste-12345'
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ifError(error)
  try {
    const device = await newKey()
    const sk = await newKey()
    const loginBody = { email, password, deviceName: 'PC de teste', tpm: false, devicePublicKey: device.pub, sessionPublicKey: sk.pub }

    const wrong = await call('/v1/auth/login', { device, body: { ...loginBody, password: 'errada' } })
    assert.deepEqual([wrong.status, wrong.json], [401, { error: 'credenciais_invalidas' }])

    const login = await call('/v1/auth/login', { device, body: loginBody })
    assert.equal(login.status, 200, JSON.stringify(login.json))
    const session = { access: login.json.accessToken as string, key: sk }

    const me = await call('/v1/me', { session })
    assert.equal(me.status, 200)
    assert.equal(me.json.email, email)
    assert.equal(me.json.plan, 'free')

    const list = await call('/v1/devices', { session })
    const deviceId = list.json.devices[0].id as string
    assert.equal((await call('/v1/devices/rename', { session, body: { deviceId, name: 'Estúdio' } })).status, 200)
    const row = await admin.from('devices').select('name').eq('id', deviceId).single()
    assert.equal(row.data?.name, 'Estúdio')

    const sk2 = await newKey()
    const refreshed = await call('/v1/session/refresh', {
      device,
      body: { refreshToken: login.json.refreshToken, devicePublicKey: device.pub, sessionPublicKey: sk2.pub },
    })
    assert.equal(refreshed.status, 200)
    assert.equal((await call('/v1/me', { session })).status, 401, 'token antigo caiu')
    const session2 = { access: refreshed.json.accessToken as string, key: sk2 }

    assert.equal((await call('/v1/devices/revoke', { session: session2, body: { deviceId } })).status, 200)
    assert.equal((await call('/v1/me', { session: session2 })).status, 401, 'revogar derruba a sessão')
    assert.equal((await call('/v1/admin')).status, 404)
  } finally {
    await admin.auth.admin.deleteUser(data.user.id)
  }
})
