import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLauncherApi } from '../src/handler.ts'
import { buildRequest, newKey, type CallOpts, type Key } from './client.ts'
import { FakeAuth, FakeStore } from './fakes.ts'

const PENDING_KEY = Buffer.alloc(32, 7).toString('base64')

async function setup(now = () => new Date()) {
  const auth = new FakeAuth()
  const store = new FakeStore()
  const api = await createLauncherApi({ auth, store, clock: now, pendingKeyBase64: PENDING_KEY })
  const call = async (path: string, o: CallOpts = {}) => {
    const res = await api(await buildRequest(path, o), { ip: o.ip ?? '10.0.0.1' })
    return { status: res.status, json: (await res.json()) as Record<string, any>, headers: res.headers }
  }
  return { auth, store, call }
}

type Ctx = Awaited<ReturnType<typeof setup>>

async function login(ctx: Ctx, email: string, password: string, device: Key, session: Key, extra: Partial<CallOpts> = {}) {
  return ctx.call('/v1/auth/login', {
    device,
    body: { email, password, deviceName: 'PC do Gabriel', tpm: true, devicePublicKey: device.pub, sessionPublicKey: session.pub },
    ...extra,
  })
}

async function loggedIn(ctx: Ctx, email = 'a@test.dev') {
  ctx.auth.add(email, 'Senha-12345')
  const device = await newKey()
  const sk = await newKey()
  const r = await login(ctx, email, 'Senha-12345', device, sk)
  assert.equal(r.status, 200, JSON.stringify(r.json))
  return { device, sk, access: r.json.accessToken as string, refresh: r.json.refreshToken as string }
}

test('login sem MFA abre sessão e /v1/me responde', async () => {
  const ctx = await setup()
  const s = await loggedIn(ctx)
  assert.match(s.access, /^vla_/)
  assert.match(s.refresh, /^vlr_/)
  const me = await ctx.call('/v1/me', { session: { access: s.access, key: s.sk } })
  assert.equal(me.status, 200)
  assert.deepEqual(me.json, { email: 'a@test.dev', plan: 'free', addons: [], mfaEnabled: false, device: { id: ctx.store.devices[0]!.id, name: 'PC do Gabriel' } })
  assert.equal(me.headers.get('cache-control'), 'no-store')
  assert.equal(ctx.store.sessions[0]!.accessHash.includes('vla_'), false, 'banco guarda só o hash')
  assert.equal(ctx.auth.signedOut.length, 1, 'a sessão do Supabase usada no login é encerrada')
})

test('senha errada e e-mail inexistente dão a mesma resposta', async () => {
  const ctx = await setup()
  ctx.auth.add('a@test.dev', 'Senha-12345')
  const d = await newKey(); const k = await newKey()
  const wrong = await login(ctx, 'a@test.dev', 'errada', d, k)
  const unknown = await login(ctx, 'ninguem@test.dev', 'Senha-12345', d, k)
  assert.equal(wrong.status, 401)
  assert.deepEqual(wrong, { ...unknown, headers: wrong.headers })
  assert.deepEqual(wrong.json, { error: 'credenciais_invalidas' })
})

test('assinatura do dispositivo: chave errada, corpo adulterado, horário fora da janela e nonce repetido', async () => {
  const ctx = await setup()
  ctx.auth.add('a@test.dev', 'Senha-12345')
  const d = await newKey(); const other = await newKey(); const k = await newKey()
  const body = { email: 'a@test.dev', password: 'Senha-12345', deviceName: 'PC', tpm: true, devicePublicKey: d.pub, sessionPublicKey: k.pub }
  assert.equal((await ctx.call('/v1/auth/login', { device: other, body })).status, 401)
  assert.equal((await ctx.call('/v1/auth/login', { device: d, body, tamperBody: true })).status, 401)
  assert.equal((await ctx.call('/v1/auth/login', { device: d, body, timestamp: Math.floor(Date.now() / 1000) - 120 })).status, 401)
  assert.equal((await ctx.call('/v1/auth/login', { device: d, body, nonce: 'nonce-fixo-0001' })).status, 200)
  assert.equal((await ctx.call('/v1/auth/login', { device: d, body, nonce: 'nonce-fixo-0001' })).status, 401)
})

test('limite de tentativas por e-mail e por IP', async () => {
  const ctx = await setup()
  ctx.auth.add('a@test.dev', 'Senha-12345')
  const d = await newKey(); const k = await newKey()
  for (let i = 0; i < 5; i++) assert.equal((await login(ctx, 'a@test.dev', 'errada', d, k)).status, 401)
  const blocked = await login(ctx, 'a@test.dev', 'Senha-12345', d, k)
  assert.equal(blocked.status, 429)
  assert.deepEqual(blocked.json, { error: 'muitas_tentativas' })
  for (let i = 0; i < 30; i++) await login(ctx, `x${i}@test.dev`, 'x', d, k, { ip: '10.9.9.9' })
  ctx.auth.add('b@test.dev', 'Senha-12345')
  assert.equal((await login(ctx, 'b@test.dev', 'Senha-12345', d, k, { ip: '10.9.9.9' })).status, 429)
  assert.equal((await login(ctx, 'b@test.dev', 'Senha-12345', d, k, { ip: '10.0.0.2' })).status, 200)
})

test('login com MFA: código errado conta tentativas, outro dispositivo não usa o pendente, código certo abre sessão aal2', async () => {
  const ctx = await setup()
  ctx.auth.add('m@test.dev', 'Senha-12345', true)
  const d = await newKey(); const k = await newKey(); const intruso = await newKey()
  const r = await login(ctx, 'm@test.dev', 'Senha-12345', d, k)
  assert.equal(r.status, 200)
  assert.equal(r.json.status, 'mfa_required')
  assert.equal(r.json.accessToken, undefined)
  const pendingId = r.json.pendingId as string

  const roubo = await ctx.call('/v1/auth/mfa', { device: intruso, body: { pendingId, code: '123456', devicePublicKey: intruso.pub, sessionPublicKey: k.pub } })
  assert.equal(roubo.status, 401)
  const errado = await ctx.call('/v1/auth/mfa', { device: d, body: { pendingId, code: '000000', devicePublicKey: d.pub, sessionPublicKey: k.pub } })
  assert.deepEqual([errado.status, errado.json], [401, { error: 'codigo_invalido' }])
  const ok = await ctx.call('/v1/auth/mfa', { device: d, body: { pendingId, code: '123456', devicePublicKey: d.pub, sessionPublicKey: k.pub } })
  assert.equal(ok.status, 200)
  assert.equal(ctx.store.sessions[0]!.aal, 'aal2')
  assert.equal(ctx.store.pending.length, 0, 'pendente é apagado depois do uso')
  const reuse = await ctx.call('/v1/auth/mfa', { device: d, body: { pendingId, code: '123456', devicePublicKey: d.pub, sessionPublicKey: k.pub } })
  assert.equal(reuse.status, 401)
})

test('MFA: 5 códigos errados queimam o pendente; pendente vencido não vale', async () => {
  let now = new Date('2026-12-01T12:00:00Z')
  const ctx = await setup(() => now)
  ctx.auth.add('m@test.dev', 'Senha-12345', true)
  const d = await newKey(); const k = await newKey()
  const ts = () => Math.floor(now.getTime() / 1000)
  const p1 = (await login(ctx, 'm@test.dev', 'Senha-12345', d, k, { timestamp: ts() })).json.pendingId
  for (let i = 0; i < 5; i++) {
    await ctx.call('/v1/auth/mfa', { device: d, timestamp: ts(), body: { pendingId: p1, code: '000000', devicePublicKey: d.pub, sessionPublicKey: k.pub } })
  }
  assert.equal((await ctx.call('/v1/auth/mfa', { device: d, timestamp: ts(), body: { pendingId: p1, code: '123456', devicePublicKey: d.pub, sessionPublicKey: k.pub } })).status, 401)
  const p2 = (await login(ctx, 'm@test.dev', 'Senha-12345', d, k, { timestamp: ts() })).json.pendingId
  now = new Date(now.getTime() + 6 * 60_000)
  assert.equal((await ctx.call('/v1/auth/mfa', { device: d, timestamp: ts(), body: { pendingId: p2, code: '123456', devicePublicKey: d.pub, sessionPublicKey: k.pub } })).status, 401)
})

test('sessão: sem assinatura, chave de sessão errada, token expirado', async () => {
  let now = new Date('2026-12-01T12:00:00Z')
  const ctx = await setup(() => now)
  ctx.auth.add('a@test.dev', 'Senha-12345')
  const d = await newKey(); const k = await newKey(); const outra = await newKey()
  const ts = () => Math.floor(now.getTime() / 1000)
  const r = await login(ctx, 'a@test.dev', 'Senha-12345', d, k, { timestamp: ts() })
  const access = r.json.accessToken
  assert.equal((await ctx.call('/v1/me', { session: { access, key: outra }, timestamp: ts() })).status, 401)
  assert.equal((await ctx.call('/v1/me', { session: { access: 'vla_falso', key: k }, timestamp: ts() })).status, 401)
  assert.equal((await ctx.call('/v1/me', { timestamp: ts() })).status, 401)
  assert.equal((await ctx.call('/v1/me', { session: { access, key: k }, timestamp: ts() })).status, 200)
  now = new Date(now.getTime() + 16 * 60_000)
  const exp = await ctx.call('/v1/me', { session: { access, key: k }, timestamp: ts() })
  assert.deepEqual([exp.status, exp.json], [401, { error: 'sessao_expirada' }])
})

test('refresh gira os tokens e a chave de sessão; token antigo e refresh reusado não valem', async () => {
  const ctx = await setup()
  const s = await loggedIn(ctx)
  const k2 = await newKey()
  const r = await ctx.call('/v1/session/refresh', { device: s.device, body: { refreshToken: s.refresh, devicePublicKey: s.device.pub, sessionPublicKey: k2.pub } })
  assert.equal(r.status, 200)
  assert.notEqual(r.json.accessToken, s.access)
  assert.equal((await ctx.call('/v1/me', { session: { access: s.access, key: s.sk } })).status, 401)
  assert.equal((await ctx.call('/v1/me', { session: { access: r.json.accessToken, key: s.sk } })).status, 401, 'chave de sessão antiga não vale')
  assert.equal((await ctx.call('/v1/me', { session: { access: r.json.accessToken, key: k2 } })).status, 200)
  const reuse = await ctx.call('/v1/session/refresh', { device: s.device, body: { refreshToken: s.refresh, devicePublicKey: s.device.pub, sessionPublicKey: k2.pub } })
  assert.equal(reuse.status, 401)
})

test('refresh exige a chave do mesmo dispositivo', async () => {
  const ctx = await setup()
  const s = await loggedIn(ctx)
  const outro = await newKey(); const k2 = await newKey()
  const r = await ctx.call('/v1/session/refresh', { device: outro, body: { refreshToken: s.refresh, devicePublicKey: outro.pub, sessionPublicKey: k2.pub } })
  assert.equal(r.status, 401)
})

test('plano vem dos direitos de acesso', async () => {
  const ctx = await setup()
  const s = await loggedIn(ctx)
  const userId = ctx.store.sessions[0]!.userId
  ctx.store.entitlements.set(userId, [
    { product_id: 'pro', product_kind: 'plan', starts_at: '2026-01-01T00:00:00Z', expires_at: null, revoked_at: null },
    { product_id: 'addon_sprites', product_kind: 'addon', starts_at: '2026-01-01T00:00:00Z', expires_at: null, revoked_at: null },
  ])
  const me = await ctx.call('/v1/me', { session: { access: s.access, key: s.sk } })
  assert.equal(me.json.plan, 'pro')
  assert.deepEqual(me.json.addons, ['addon_sprites'])
})

test('dispositivos: lista marca o atual; renomear/revogar só os próprios; revogar o atual derruba a sessão', async () => {
  const ctx = await setup()
  const a = await loggedIn(ctx, 'a@test.dev')
  const b = await loggedIn(ctx, 'b@test.dev')
  const sa = { access: a.access, key: a.sk }
  const list = await ctx.call('/v1/devices', { session: sa })
  assert.equal(list.status, 200)
  assert.equal(list.json.devices.length, 1)
  assert.equal(list.json.devices[0].current, true)
  const myId = list.json.devices[0].id
  const bId = ctx.store.devices.find((d) => d.name && d.id !== myId)!.id

  assert.equal((await ctx.call('/v1/devices/rename', { session: sa, body: { deviceId: myId, name: 'Estúdio' } })).status, 200)
  assert.equal(ctx.store.devices.find((d) => d.id === myId)!.name, 'Estúdio')
  assert.equal((await ctx.call('/v1/devices/rename', { session: sa, body: { deviceId: myId, name: 'x'.repeat(41) } })).status, 400)
  assert.equal((await ctx.call('/v1/devices/rename', { session: sa, body: { deviceId: bId, name: 'roubado' } })).status, 404)
  assert.equal((await ctx.call('/v1/devices/revoke', { session: sa, body: { deviceId: bId } })).status, 404)
  assert.equal((await ctx.call('/v1/me', { session: { access: b.access, key: b.sk } })).status, 200)

  assert.equal((await ctx.call('/v1/devices/revoke', { session: sa, body: { deviceId: myId } })).status, 200)
  assert.equal((await ctx.call('/v1/me', { session: sa })).status, 401)
  // A mesma chave de dispositivo revogada não volta a logar: o Launcher precisa gerar outra.
  const again = await login(ctx, 'a@test.dev', 'Senha-12345', a.device, await newKey())
  assert.deepEqual([again.status, again.json], [403, { error: 'dispositivo_revogado' }])
})

test('ativar MFA pede a senha, confirma com código e derruba as outras sessões', async () => {
  const ctx = await setup()
  const s1 = await loggedIn(ctx)
  const d2 = await newKey(); const k2 = await newKey()
  const s2 = await login(ctx, 'a@test.dev', 'Senha-12345', d2, k2)
  const sess1 = { access: s1.access, key: s1.sk }

  assert.equal((await ctx.call('/v1/mfa/enroll/start', { session: sess1, body: { password: 'errada' } })).status, 401)
  const start = await ctx.call('/v1/mfa/enroll/start', { session: sess1, body: { password: 'Senha-12345' } })
  assert.equal(start.status, 200)
  assert.equal(start.json.secret, 'SEGREDO')
  assert.ok(start.json.qr.startsWith('data:image/'))
  const bad = await ctx.call('/v1/mfa/enroll/confirm', { session: sess1, body: { pendingId: start.json.pendingId, code: '000000' } })
  assert.equal(bad.status, 401)
  const ok = await ctx.call('/v1/mfa/enroll/confirm', { session: sess1, body: { pendingId: start.json.pendingId, code: '654321' } })
  assert.equal(ok.status, 200)

  const me = await ctx.call('/v1/me', { session: sess1 })
  assert.equal(me.json.mfaEnabled, true)
  assert.equal(ctx.store.sessions.find((x) => x.accessHash && !x.revoked)?.aal, 'aal2')
  assert.equal((await ctx.call('/v1/me', { session: { access: s2.json.accessToken, key: k2 } })).status, 401, 'outras sessões caem')
  assert.equal((await ctx.call('/v1/mfa/enroll/start', { session: sess1, body: { password: 'Senha-12345' } })).status, 409)
})

test('logout revoga a sessão', async () => {
  const ctx = await setup()
  const s = await loggedIn(ctx)
  const sess = { access: s.access, key: s.sk }
  assert.equal((await ctx.call('/v1/session/logout', { session: sess, body: {} })).status, 200)
  assert.equal((await ctx.call('/v1/me', { session: sess })).status, 401)
})

test('rotas desconhecidas, método errado, JSON inválido e corpo grande', async () => {
  const ctx = await setup()
  const s = await loggedIn(ctx)
  const sess = { access: s.access, key: s.sk }
  const nf = await ctx.call('/v1/admin', { session: sess })
  assert.deepEqual([nf.status, nf.json], [404, { error: 'nao_encontrado' }])
  assert.equal((await ctx.call('/v1/me', { session: sess, method: 'POST', body: {} })).status, 404)
  assert.equal((await ctx.call('/v1/devices/rename', { session: sess, body: 'nao-e-objeto' })).status, 400)
  const big = await ctx.call('/v1/devices/rename', { session: sess, body: { deviceId: crypto.randomUUID(), name: 'x'.repeat(20_000) } })
  assert.equal(big.status, 413)
})
