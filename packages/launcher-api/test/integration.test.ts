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
    // JWT do site: a pessoa "logada no navegador".
    const { createClient } = await import('@supabase/supabase-js')
    const browser = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } })
    const signed = await browser.auth.signInWithPassword({ email, password })
    assert.ifError(signed.error)
    const jwt = signed.data.session!.access_token
    const site = async (path: string, body: unknown) => {
      const res = await fetch(`${base}${path}`, { method: 'POST', headers: { authorization: `Bearer ${jwt}`, 'content-type': 'application/json' }, body: JSON.stringify(body) })
      return { status: res.status, json: (await res.json()) as Record<string, any> }
    }

    const device = await newKey()
    const sk = await newKey()
    const start = await call('/v1/connect/start', { device, body: { deviceName: 'PC de teste', tpm: false, devicePublicKey: device.pub, loopbackPort: 51234 } })
    assert.equal(start.status, 200, JSON.stringify(start.json))
    const pollBody = { deviceCode: start.json.deviceCode, devicePublicKey: device.pub, sessionPublicKey: sk.pub }
    assert.deepEqual((await call('/v1/connect/poll', { device, body: pollBody })).json, { status: 'pending' })

    const look = await site('/v1/connect/lookup', { userCode: start.json.userCode })
    assert.equal(look.json.deviceName, 'PC de teste')
    const approved = await site('/v1/connect/approve', { userCode: start.json.userCode, approve: true })
    assert.equal(approved.status, 200)
    // O site mandaria o navegador para o loopback do Launcher; aqui pegamos o token direto da resposta.
    const approvalToken = new URL(approved.json.redirect).searchParams.get('token')!
    assert.deepEqual((await call('/v1/connect/poll', { device, body: pollBody })).json, { status: 'pending' }, 'sem a confirmação não entra')
    const got = await call('/v1/connect/poll', { device, body: { ...pollBody, approvalToken } })
    assert.equal(got.json.status, 'ok', JSON.stringify(got.json))
    const session = { access: got.json.accessToken as string, key: sk }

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
      body: { refreshToken: got.json.refreshToken, devicePublicKey: device.pub, sessionPublicKey: sk2.pub },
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
