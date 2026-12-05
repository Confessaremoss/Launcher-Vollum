import { test } from 'node:test'
import { sha256Hex } from '@vellum/contracts'
import assert from 'node:assert/strict'
import { createLauncherApi } from '../src/handler.ts'
import { buildRequest, newKey, type CallOpts, type Key } from './client.ts'
import { FakeAuth, FakeStore, fakeJwt } from './fakes.ts'

async function setup(now = () => new Date()) {
  const auth = new FakeAuth()
  const store = new FakeStore()
  store.auth = auth
  store.now = () => now().getTime()
  const api = await createLauncherApi({ auth, store, clock: now, siteUrl: 'https://vellum.test' })
  const call = async (path: string, o: CallOpts = {}) => {
    const res = await api(await buildRequest(path, o), { ip: o.ip ?? '10.0.0.1' })
    return { status: res.status, json: (await res.json()) as Record<string, any>, headers: res.headers }
  }
  /** Chamada do SITE: Bearer = JWT do Supabase da pessoa logada, sem assinatura de dispositivo. */
  const site = async (path: string, jwt: string | null, body: unknown, method = 'POST') => {
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (jwt) headers.authorization = `Bearer ${jwt}`
    const res = await api(new Request(`https://api.vellum.test${path}`, { method, headers, body: typeof body === 'string' ? body : JSON.stringify(body) }), { ip: '10.0.0.50' })
    return { status: res.status, json: (await res.json()) as Record<string, any> }
  }
  return { auth, store, call, site, now }
}

type Ctx = Awaited<ReturnType<typeof setup>>

async function start(ctx: Ctx, device: Key, extra: Partial<CallOpts> = {}) {
  return ctx.call('/v1/connect/start', { device, body: { deviceName: 'PC do Gabriel', tpm: true, devicePublicKey: device.pub, loopbackPort: 51234 }, ...extra })
}

async function poll(ctx: Ctx, device: Key, deviceCode: string, session: Key, extra: Partial<CallOpts> = {}, approvalToken?: string) {
  const body = { deviceCode, devicePublicKey: device.pub, sessionPublicKey: session.pub, ...(approvalToken ? { approvalToken } : {}) }
  return ctx.call('/v1/connect/poll', { device, body, ...extra })
}

/** Token que o site manda para o loopback do PC que aprovou (http://127.0.0.1:<porta>/callback?token=…). */
function tokenFrom(redirect: string): string {
  const u = new URL(redirect)
  assert.equal(u.origin, 'http://127.0.0.1:51234')
  assert.equal(u.pathname, '/callback')
  return u.searchParams.get('token') ?? ''
}

/** Fluxo completo: Launcher pede, pessoa aprova no site, Launcher recebe a sessão. */
async function connected(ctx: Ctx, email = 'a@test.dev', mfa = false) {
  const user = ctx.auth.add(email, mfa)
  const device = await newKey()
  const sk = await newKey()
  const s = await start(ctx, device)
  assert.equal(s.status, 200, JSON.stringify(s.json))
  const ok = await ctx.site('/v1/connect/approve', fakeJwt(user.id, mfa ? 'aal2' : 'aal1'), { userCode: s.json.userCode, approve: true })
  assert.equal(ok.status, 200, JSON.stringify(ok.json))
  const r = await poll(ctx, device, s.json.deviceCode, sk, {}, tokenFrom(ok.json.redirect))
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.status, 'ok')
  return { user, device, sk, access: r.json.accessToken as string, refresh: r.json.refreshToken as string }
}

test('conexão pelo navegador: pedir, conferir, aprovar e receber a sessão', async () => {
  const ctx = await setup()
  const user = ctx.auth.add('a@test.dev')
  const device = await newKey(); const sk = await newKey()
  const s = await start(ctx, device)
  assert.equal(s.status, 200)
  assert.match(s.json.userCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/)
  assert.match(s.json.deviceCode, /^vld_/)
  assert.equal(s.json.verificationUri, `https://vellum.test/connect?code=${s.json.userCode}`)
  assert.deepEqual([s.json.expiresIn, s.json.interval], [600, 3])
  assert.ok(!ctx.store.connects[0]!.deviceCodeHash.includes('vld_'), 'banco guarda só o hash do código do dispositivo')

  assert.deepEqual((await poll(ctx, device, s.json.deviceCode, sk)).json, { status: 'pending' })

  const jwt = fakeJwt(user.id)
  const look = await ctx.site('/v1/connect/lookup', jwt, { userCode: s.json.userCode.toLowerCase().replace('-', '') })
  assert.equal(look.status, 200)
  assert.equal(look.json.deviceName, 'PC do Gabriel')
  assert.equal(look.json.requesterIp, '10.0.x.x', 'IP do pedido aparece mascarado')

  const ok = await ctx.site('/v1/connect/approve', jwt, { userCode: s.json.userCode, approve: true })
  assert.equal(ok.status, 200)
  const token = tokenFrom(ok.json.redirect)
  // Aprovado, mas sem a confirmação que só chega pelo loopback deste PC: continua esperando.
  assert.deepEqual((await poll(ctx, device, s.json.deviceCode, sk)).json, { status: 'pending' })
  assert.equal((await poll(ctx, device, s.json.deviceCode, sk, {}, 'vlc_confirmacao_falsa_123456')).status, 401)
  const r = await poll(ctx, device, s.json.deviceCode, sk, {}, token)
  assert.equal(r.json.status, 'ok')
  assert.match(r.json.accessToken, /^vla_/)
  assert.match(r.json.refreshToken, /^vlr_/)
  assert.equal(ctx.store.sessions[0]!.aal, 'aal1')

  const me = await ctx.call('/v1/me', { session: { access: r.json.accessToken, key: sk } })
  assert.equal(me.status, 200)
  assert.deepEqual(me.json, { email: 'a@test.dev', plan: 'free', addons: [], mfaEnabled: false, device: { id: ctx.store.devices[0]!.id, name: 'PC do Gabriel' } })
  assert.equal(me.headers.get('cache-control'), 'no-store')

  // O mesmo pedido não abre uma segunda sessão.
  assert.equal((await poll(ctx, device, s.json.deviceCode, sk, {}, token)).status, 401)
})

test('pedido recusado, vencido e código do dispositivo usado por outra chave', async () => {
  let now = new Date('2026-12-01T12:00:00Z')
  const ctx = await setup(() => now)
  const user = ctx.auth.add('a@test.dev')
  const ts = () => Math.floor(now.getTime() / 1000)
  const d = await newKey(); const sk = await newKey(); const intruso = await newKey()

  const s1 = await start(ctx, d, { timestamp: ts() })
  assert.equal((await poll(ctx, intruso, s1.json.deviceCode, sk, { timestamp: ts() })).status, 401, 'código do dispositivo é preso à chave que pediu')
  assert.equal((await ctx.site('/v1/connect/approve', fakeJwt(user.id), { userCode: s1.json.userCode, approve: false })).status, 200)
  assert.deepEqual((await poll(ctx, d, s1.json.deviceCode, sk, { timestamp: ts() })).json, { status: 'denied' })
  assert.equal((await ctx.site('/v1/connect/approve', fakeJwt(user.id), { userCode: s1.json.userCode, approve: true })).status, 404, 'recusado não vira aprovado')

  const s2 = await start(ctx, d, { timestamp: ts() })
  now = new Date(now.getTime() + 11 * 60_000)
  assert.deepEqual((await poll(ctx, d, s2.json.deviceCode, sk, { timestamp: ts() })).json, { status: 'expired' })
  assert.equal((await ctx.site('/v1/connect/approve', fakeJwt(user.id), { userCode: s2.json.userCode, approve: true })).status, 404)
  assert.equal((await poll(ctx, d, 'vld_inexistente_inexistente', sk, { timestamp: ts() })).status, 401)
})

test('aprovar exige login no site, e aal2 para quem tem MFA', async () => {
  const ctx = await setup()
  const m = ctx.auth.add('m@test.dev', true)
  const d = await newKey(); const sk = await newKey()
  const s = await start(ctx, d)
  const code = s.json.userCode
  assert.deepEqual(await ctx.site('/v1/connect/approve', null, { userCode: code, approve: true }), { status: 401, json: { error: 'sessao_invalida' } })
  assert.equal((await ctx.site('/v1/connect/approve', 'jwt.falso.aal2', { userCode: code, approve: true })).status, 401)
  assert.deepEqual(await ctx.site('/v1/connect/approve', fakeJwt(m.id, 'aal1'), { userCode: code, approve: true }), { status: 403, json: { error: 'mfa_obrigatorio' } })
  assert.equal((await ctx.site('/v1/connect/lookup', fakeJwt(m.id, 'aal1'), { userCode: code })).status, 403)
  const ok = await ctx.site('/v1/connect/approve', fakeJwt(m.id, 'aal2'), { userCode: code, approve: true })
  assert.equal(ok.status, 200)
  const r = await poll(ctx, d, s.json.deviceCode, sk, {}, tokenFrom(ok.json.redirect))
  assert.equal(r.json.status, 'ok')
  assert.equal(ctx.store.sessions[0]!.aal, 'aal2')
})

test('código curto errado ou malformado dá o mesmo 404', async () => {
  const ctx = await setup()
  const u = ctx.auth.add('a@test.dev')
  for (const userCode of ['BCDF-GHJK', 'xxxx', '', 'BCDF-GHJ0']) {
    assert.deepEqual(await ctx.site('/v1/connect/approve', fakeJwt(u.id), { userCode, approve: true }), { status: 404, json: { error: 'codigo_invalido' } })
  }
  assert.equal((await ctx.site('/v1/connect/approve', fakeJwt(u.id), 'nao-e-json')).status, 400)
})

test('limite de pedidos de conexão por IP e por chave do dispositivo', async () => {
  const ctx = await setup()
  for (let i = 0; i < 10; i++) assert.equal((await start(ctx, await newKey(), { ip: '10.9.9.9' })).status, 200)
  assert.equal((await start(ctx, await newKey(), { ip: '10.9.9.9' })).status, 429)
  assert.equal((await start(ctx, await newKey(), { ip: '10.0.0.2' })).status, 200)
  const d = await newKey()
  for (let i = 0; i < 5; i++) assert.equal((await start(ctx, d, { ip: `10.1.0.${i}` })).status, 200)
  assert.equal((await start(ctx, d, { ip: '10.1.0.99' })).status, 429, 'a mesma chave não gera pedidos sem fim trocando de IP')
})

test('sem IP conhecido o pedido é aceito, mas sem IP para mostrar', async () => {
  const ctx = await setup()
  const u = ctx.auth.add('a@test.dev')
  const s = await start(ctx, await newKey(), { ip: '' })
  assert.equal(s.status, 200)
  const look = await ctx.site('/v1/connect/lookup', fakeJwt(u.id), { userCode: s.json.userCode })
  assert.equal(look.json.requesterIp, null)
})

test('aprovação perto do fim do prazo ainda vale por 2 minutos a partir da decisão', async () => {
  let now = new Date('2026-12-01T12:00:00Z')
  const ctx = await setup(() => now)
  const u = ctx.auth.add('a@test.dev')
  const ts = () => Math.floor(now.getTime() / 1000)
  const d = await newKey(); const sk = await newKey()
  const s = await start(ctx, d, { timestamp: ts() })
  now = new Date(now.getTime() + 9 * 60_000 + 50_000)
  const ok = await ctx.site('/v1/connect/approve', fakeJwt(u.id), { userCode: s.json.userCode, approve: true })
  now = new Date(now.getTime() + 30_000) // passou dos 10 min do pedido
  assert.equal((await poll(ctx, d, s.json.deviceCode, sk, { timestamp: ts() }, tokenFrom(ok.json.redirect))).json.status, 'ok')

  const s2 = await start(ctx, d, { timestamp: ts() })
  const ok2 = await ctx.site('/v1/connect/approve', fakeJwt(u.id), { userCode: s2.json.userCode, approve: true })
  now = new Date(now.getTime() + 3 * 60_000)
  assert.deepEqual((await poll(ctx, d, s2.json.deviceCode, await newKey(), { timestamp: ts() }, tokenFrom(ok2.json.redirect))).json, { status: 'expired' })
})

test('site: muitas tentativas de código errado bloqueiam a pessoa por um tempo', async () => {
  const ctx = await setup()
  const u = ctx.auth.add('a@test.dev')
  for (let i = 0; i < 10; i++) assert.equal((await ctx.site('/v1/connect/lookup', fakeJwt(u.id), { userCode: 'BCDF-GHJK' })).status, 404)
  assert.deepEqual(await ctx.site('/v1/connect/lookup', fakeJwt(u.id), { userCode: 'BCDF-GHJK' }), { status: 429, json: { error: 'muitas_tentativas' } })
  const s = await start(ctx, await newKey())
  assert.equal((await ctx.site('/v1/connect/approve', fakeJwt(u.id), { userCode: s.json.userCode, approve: true })).status, 429, 'nem com o código certo')
})

test('quem ativa MFA depois de conectar sem MFA precisa conectar de novo', async () => {
  const ctx = await setup()
  const a = await connected(ctx)
  a.user.mfa = true
  const r = await ctx.call('/v1/session/refresh', { device: a.device, body: { refreshToken: a.refresh, devicePublicKey: a.device.pub, sessionPublicKey: (await newKey()).pub } })
  assert.deepEqual([r.status, r.json], [401, { error: 'sessao_invalida' }])
})

test('assinatura do dispositivo: chave errada, corpo adulterado, horário fora da janela e nonce repetido', async () => {
  const ctx = await setup()
  const d = await newKey(); const other = await newKey()
  const body = { deviceName: 'PC', tpm: true, devicePublicKey: d.pub, loopbackPort: 51234 }
  assert.equal((await ctx.call('/v1/connect/start', { device: other, body })).status, 401)
  assert.equal((await ctx.call('/v1/connect/start', { device: d, body, tamperBody: true })).status, 401)
  assert.equal((await ctx.call('/v1/connect/start', { device: d, body, timestamp: Math.floor(Date.now() / 1000) - 120 })).status, 401)
  assert.equal((await ctx.call('/v1/connect/start', { device: d, body, nonce: 'nonce-fixo-0001' })).status, 200)
  assert.equal((await ctx.call('/v1/connect/start', { device: d, body, nonce: 'nonce-fixo-0001' })).status, 401)
})

test('reconectar o mesmo PC derruba a sessão anterior dele', async () => {
  const ctx = await setup()
  const a = await connected(ctx)
  const s = await start(ctx, a.device)
  const ok = await ctx.site('/v1/connect/approve', fakeJwt(a.user.id), { userCode: s.json.userCode, approve: true })
  const k2 = await newKey()
  const r = await poll(ctx, a.device, s.json.deviceCode, k2, {}, tokenFrom(ok.json.redirect))
  assert.equal(r.json.status, 'ok')
  assert.equal(ctx.store.devices.length, 1, 'mesma chave = mesmo dispositivo')
  assert.equal((await ctx.call('/v1/me', { session: { access: a.access, key: a.sk } })).status, 401)
  assert.equal((await ctx.call('/v1/me', { session: { access: r.json.accessToken, key: k2 } })).status, 200)
})

test('sessão: sem assinatura, chave de sessão errada, token expirado', async () => {
  let now = new Date('2026-12-01T12:00:00Z')
  const ctx = await setup(() => now)
  const ts = () => Math.floor(now.getTime() / 1000)
  const outra = await newKey()
  const user = ctx.auth.add('a@test.dev')
  const d = await newKey(); const k = await newKey()
  const s = await start(ctx, d, { timestamp: ts() })
  const ok = await ctx.site('/v1/connect/approve', fakeJwt(user.id), { userCode: s.json.userCode, approve: true })
  const access = (await poll(ctx, d, s.json.deviceCode, k, { timestamp: ts() }, tokenFrom(ok.json.redirect))).json.accessToken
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
  const s = await connected(ctx)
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
  const s = await connected(ctx)
  const outro = await newKey(); const k2 = await newKey()
  const r = await ctx.call('/v1/session/refresh', { device: outro, body: { refreshToken: s.refresh, devicePublicKey: outro.pub, sessionPublicKey: k2.pub } })
  assert.equal(r.status, 401)
})

test('plano vem dos direitos de acesso', async () => {
  const ctx = await setup()
  const s = await connected(ctx)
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
  const a = await connected(ctx, 'a@test.dev')
  const b = await connected(ctx, 'b@test.dev')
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
  // A mesma chave de dispositivo revogada não volta a entrar: o Launcher precisa gerar outra.
  const again = await start(ctx, a.device)
  const ok2 = await ctx.site('/v1/connect/approve', fakeJwt(a.user.id), { userCode: again.json.userCode, approve: true })
  const denied = await poll(ctx, a.device, again.json.deviceCode, await newKey(), {}, tokenFrom(ok2.json.redirect))
  assert.deepEqual([denied.status, denied.json], [403, { error: 'dispositivo_revogado' }])
})

test('logout revoga a sessão', async () => {
  const ctx = await setup()
  const s = await connected(ctx)
  const sess = { access: s.access, key: s.sk }
  assert.equal((await ctx.call('/v1/session/logout', { session: sess, body: {} })).status, 200)
  assert.equal((await ctx.call('/v1/me', { session: sess })).status, 401)
})

test('rotas desconhecidas, método errado, JSON inválido e corpo grande', async () => {
  const ctx = await setup()
  const s = await connected(ctx)
  const sess = { access: s.access, key: s.sk }
  const nf = await ctx.call('/v1/admin', { session: sess })
  assert.deepEqual([nf.status, nf.json], [404, { error: 'nao_encontrado' }])
  assert.equal((await ctx.call('/v1/me', { session: sess, method: 'POST', body: {} })).status, 404)
  assert.equal((await ctx.call('/v1/devices/rename', { session: sess, body: 'nao-e-objeto' })).status, 400)
  const big = await ctx.call('/v1/devices/rename', { session: sess, body: { deviceId: crypto.randomUUID(), name: 'x'.repeat(20_000) } })
  assert.equal(big.status, 413)
})

test('licença por HWID: resgata a key, ativa neste PC, outro PC é recusado e o plano vale só aqui', async () => {
  const ctx = await setup()
  const a = await connected(ctx)
  const userId = ctx.store.sessions[0]!.userId
  const key = 'VLM-ABCD-EFGH-JKLM-NPQR'
  ctx.store.licenses.push({ id: crypto.randomUUID(), userId: null, keyHash: await sha256Hex('VLMABCDEFGHJKLMNPQR'), productId: 'studio', status: 'available',
    durationDays: 30, deviceId: null, activatedAt: null, expiresAt: null, keyHint: 'NPQR' })
  const sess = { access: a.access, key: a.sk }

  assert.equal((await ctx.call('/v1/licenses/redeem', { session: sess, body: { key: 'vlm-aaaa-aaaa-aaaa-aaaa' } })).status, 404, 'key inventada')
  assert.equal((await ctx.call('/v1/licenses/redeem', { session: sess, body: { key: key.toLowerCase() } })).status, 200, 'resgata')
  assert.equal((await ctx.call('/v1/licenses/redeem', { session: sess, body: { key } })).status, 404, 'não resgata duas vezes')

  let list = await ctx.call('/v1/licenses', { session: sess })
  assert.equal(list.json.licenses[0].where, 'none')
  assert.equal((await ctx.call('/v1/me', { session: sess })).json.plan, 'free', 'sem ativar não conta')
  const id = list.json.licenses[0].id
  assert.equal((await ctx.call('/v1/licenses/activate', { session: sess, body: { licenseId: id } })).status, 200)
  assert.equal((await ctx.call('/v1/me', { session: sess })).json.plan, 'studio', 'plano vale neste PC')
  list = await ctx.call('/v1/licenses', { session: sess })
  assert.equal(list.json.licenses[0].where, 'this')

  // Mesmo usuário, outro PC.
  const device2 = await newKey()
  const sk2 = await newKey()
  const s2 = await start(ctx, device2)
  const ok = await ctx.site('/v1/connect/approve', fakeJwt(userId), { userCode: s2.json.userCode, approve: true })
  const r = await poll(ctx, device2, s2.json.deviceCode, sk2, {}, tokenFrom(ok.json.redirect))
  const sess2 = { access: r.json.accessToken, key: sk2 }
  const other = await ctx.call('/v1/licenses/activate', { session: sess2, body: { licenseId: id } })
  assert.equal(other.status, 409)
  assert.equal(other.json.error, 'licenca_em_outro_pc')
  assert.equal((await ctx.call('/v1/me', { session: sess2 })).json.plan, 'free', 'no outro PC o plano não vale')
  assert.equal((await ctx.call('/v1/licenses', { session: sess2 })).json.licenses[0].where, 'other')
})

test('conta banida: sessão derrubada e site recusa aprovar', async () => {
  const ctx = await setup()
  const a = await connected(ctx)
  const userId = ctx.store.sessions[0]!.userId
  ctx.store.banned.add(userId)
  const me = await ctx.call('/v1/me', { session: { access: a.access, key: a.sk } })
  assert.equal(me.status, 403)
  assert.equal(me.json.error, 'conta_banida')
  assert.equal(ctx.store.sessions[0]!.revoked, true)
  const device = await newKey()
  const s = await start(ctx, device)
  const ok = await ctx.site('/v1/connect/approve', fakeJwt(userId), { userCode: s.json.userCode, approve: true })
  assert.equal(ok.status, 403)
})

test('tokens: FREE começa com 100, cada exportação debita, recurso PRO é recusado e plano pago é ilimitado', async () => {
  const ctx = await setup()
  const a = await connected(ctx)
  const userId = ctx.store.sessions[0]!.userId
  const sess = { access: a.access, key: a.sk }

  // Sem key grátis ativada neste PC: 0 tokens, exportação paga recusada.
  let r = await ctx.call('/v1/tokens', { session: sess })
  assert.deepEqual([r.status, r.json.balance, r.json.needsKey], [200, 0, true])
  r = await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'cloth' } })
  assert.deepEqual([r.status, r.json.error], [403, 'key_free_necessaria'])
  assert.equal((await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'raw' } })).status, 200, 'raw continua livre')
  await activateFree(ctx, userId, sess)
  r = await ctx.call('/v1/tokens', { session: sess })
  assert.deepEqual([r.status, r.json.plan, r.json.balance, r.json.watermark, r.json.needsKey], [200, 'free', 100, true, false])
  r = await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'cloth' } })
  assert.deepEqual([r.status, r.json.balance, r.json.cost], [200, 85, 15])
  r = await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'vehicle_pro' } })
  assert.deepEqual([r.status, r.json.error], [403, 'recurso_pro'])
  assert.equal((await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'inventada' } })).status, 400)
  for (const action of ['weapon_pack', 'plush_pack']) {
    r = await ctx.call('/v1/tokens/spend', { session: sess, body: { action } })
    assert.deepEqual([r.status, r.json.error], [403, 'recurso_pro'], `${action} é só PRO`)
  }
  assert.equal((await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'raw' } })).json.balance, 85, 'raw não custa')
  // Mesma Idempotency-Key: debita uma vez só; com outra ação, recusa.
  const key = crypto.randomUUID()
  assert.equal((await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'texture', idempotencyKey: key } })).json.balance, 75)
  r = await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'texture', idempotencyKey: key } })
  assert.deepEqual([r.status, r.json.balance, r.json.replay], [200, 75, true])
  assert.equal((await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'cloth', idempotencyKey: key } })).json.error, 'idempotencia_conflito')
  assert.equal((await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'texture', price: 0 } })).status, 400, 'campo extra recusado')
  for (let i = 0; i < 7; i++) assert.equal((await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'texture' } })).status, 200)
  r = await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'texture' } })
  assert.deepEqual([r.status, r.json.error], [402, 'sem_tokens'])
  assert.equal(ctx.store.wallets.get(userId), 5, 'recusa não debita')

  ctx.store.licenses.push({ id: crypto.randomUUID(), userId, keyHash: null, productId: 'pro', status: 'available',
    durationDays: null, deviceId: null, activatedAt: null, expiresAt: null, keyHint: null })
  const id = ctx.store.licenses.at(-1)!.id
  assert.equal((await ctx.call('/v1/licenses/activate', { session: sess, body: { licenseId: id } })).status, 200)
  r = await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'vehicle_pro' } })
  assert.deepEqual([r.status, r.json.plan, r.json.unlimited, r.json.watermark], [200, 'pro', true, false])
  const hist = await ctx.call('/v1/tokens/history', { session: sess })
  assert.equal(hist.json.entries[0].action, 'texture')
  assert.ok(hist.json.entries.every((e: { cost: number }) => e.cost > 0))
})

test('tokens: 30 exportações em paralelo nunca deixam saldo negativo nem cobram além do que havia', async () => {
  const ctx = await setup()
  const a = await connected(ctx, 'paralelo@test.dev')
  const userId = ctx.store.sessions.at(-1)!.userId
  const sess = { access: a.access, key: a.sk }
  await activateFree(ctx, userId, sess)
  const results = await Promise.all(Array.from({ length: 30 }, () => ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'cloth', idempotencyKey: crypto.randomUUID() } })))
  const ok = results.filter((r) => r.status === 200).length
  assert.equal(ok, 6, '100 / 15 = 6 exportações')
  assert.ok(results.filter((r) => r.status !== 200).every((r) => r.json.error === 'sem_tokens'))
  assert.equal(ctx.store.wallets.get(userId), 10)
})

async function activateFree(ctx: Ctx, userId: string, sess: { access: string; key: Key }) {
  const id = crypto.randomUUID()
  ctx.store.licenses.push({ id, userId, keyHash: null, productId: 'free', status: 'available', durationDays: null, deviceId: null, activatedAt: null, expiresAt: null, keyHint: null })
  assert.equal((await ctx.call('/v1/licenses/activate', { session: sess, body: { licenseId: id } })).status, 200)
}

test('HWID banido: nem conecta de novo nem usa a sessão', async () => {
  const ctx = await setup()
  const a = await connected(ctx, 'hwid@test.dev')
  const sess = { access: a.access, key: a.sk }
  assert.equal((await ctx.call('/v1/me', { session: sess })).status, 200)
  ctx.store.deviceBans.add(a.device.pub)
  const r = await ctx.call('/v1/me', { session: sess })
  assert.deepEqual([r.status, r.json.error], [403, 'dispositivo_banido'])
  const again = await start(ctx, a.device)
  assert.deepEqual([again.status, again.json.error], [403, 'dispositivo_banido'])
})

test('tokens ilimitados no FREE: key ∞ neste PC ou carteira liberada pelo admin; marca d’água continua e PRO segue bloqueado', async () => {
  const ctx = await setup()
  const a = await connected(ctx, 'infinito@test.dev')
  const userId = ctx.store.sessions[0]!.userId
  const sess = { access: a.access, key: a.sk }
  const id = crypto.randomUUID()
  ctx.store.licenses.push({ id, userId, keyHash: null, productId: 'free', status: 'available', durationDays: null, deviceId: null, activatedAt: null, expiresAt: null, keyHint: null, tokensMode: 'unlimited' })
  assert.equal((await ctx.call('/v1/licenses/activate', { session: sess, body: { licenseId: id } })).status, 200)
  let r = await ctx.call('/v1/tokens', { session: sess })
  assert.deepEqual([r.json.plan, r.json.unlimited, r.json.watermark, r.json.balance], ['free', true, true, null])
  r = await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'cloth' } })
  assert.deepEqual([r.status, r.json.unlimited, r.json.watermark], [200, true, true])
  assert.equal(ctx.store.ledger.length, 0, 'não debitou')
  r = await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'vehicle_pro' } })
  assert.deepEqual([r.status, r.json.error], [403, 'recurso_pro'])
  // Key bloqueada: perde o ∞.
  ctx.store.licenses.find((l) => l.id === id)!.status = 'blocked'
  assert.equal((await ctx.call('/v1/tokens', { session: sess })).json.needsKey, true)
  // Admin liberou ilimitado na carteira: vale mesmo sem key.
  ctx.store.unlimitedWallets.add(userId)
  r = await ctx.call('/v1/tokens', { session: sess })
  assert.deepEqual([r.json.unlimited, r.json.watermark], [true, true])
  assert.equal((await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'cloth' } })).status, 200)
})

test('resgate: erros do banco viram códigos claros', async () => {
  const ctx = await setup()
  const a = await connected(ctx, 'resgate@test.dev')
  const sess = { access: a.access, key: a.sk }
  for (const [db, status, code] of [['used_up', 409, 'key_esgotada'], ['expired', 410, 'key_vencida'], ['already', 409, 'key_ja_resgatada'], ['invalid', 404, 'key_invalida']] as const) {
    ctx.store.redeemKey = async () => db
    const r = await ctx.call('/v1/licenses/redeem', { session: sess, body: { key: 'VLM-ABCD-EFGH-JKLM-NPQR' } })
    assert.deepEqual([r.status, r.json.error], [status, code])
  }
})

test('E-mail + Key: conta nova é criada, key presa ao PC, sessão funciona; outro PC e e-mail errado são recusados', async () => {
  const ctx = await setup()
  const key = 'VLM-ABCD-EFGH-JKLM-NPQR'
  ctx.store.licenses.push({ id: crypto.randomUUID(), userId: null, keyHash: await sha256Hex('VLMABCDEFGHJKLMNPQR'), productId: 'pro', status: 'available', durationDays: null, deviceId: null, activatedAt: null, expiresAt: null, keyHint: 'NPQR' })
  const dev = await newKey()
  const sk = await newKey()
  const login = (device: Key, email: string, k = key) =>
    ctx.call('/v1/key/login', { device, body: { email, key: k, deviceName: 'PC', tpm: true, devicePublicKey: device.pub, sessionPublicKey: sk.pub } })
  let r = await login(dev, 'Novo@Test.dev')
  assert.equal(r.status, 200)
  assert.ok(ctx.auth.byEmail('novo@test.dev'), 'conta criada só com o e-mail')
  const me = await ctx.call('/v1/me', { session: { access: r.json.accessToken, key: sk } })
  assert.deepEqual([me.status, me.json.plan], [200, 'pro'])
  assert.equal(ctx.store.sessions.at(-1)!.aal, 'key')
  // Mesma key em outro PC: presa ao primeiro.
  r = await login(await newKey(), 'novo@test.dev')
  assert.deepEqual([r.status, r.json.error], [409, 'licenca_em_outro_pc'])
  // E-mail que não é o dono.
  r = await login(dev, 'outro@test.dev')
  assert.deepEqual([r.status, r.json.error], [401, 'email_ou_key_invalidos'])
  // Key em formato inválido.
  r = await login(dev, 'novo@test.dev', 'nada-a-ver-0000')
  assert.deepEqual([r.status, r.json.error], [401, 'email_ou_key_invalidos'])
  // Mesma pessoa, mesmo PC: entra de novo e derruba a sessão anterior.
  r = await login(dev, 'novo@test.dev')
  assert.equal(r.status, 200)
  assert.equal(ctx.store.sessions.filter((s) => !s.revoked).length, 1)
})

test('Registrar e Entrar: registrar não reusa key vinculada; entrar exige key já deste e-mail', async () => {
  const ctx = await setup()
  const key = 'VLM-ABCD-EFGH-JKLM-NPQR'
  ctx.store.licenses.push({ id: crypto.randomUUID(), userId: null, keyHash: await sha256Hex('VLMABCDEFGHJKLMNPQR'), productId: 'pro', status: 'available', durationDays: null, deviceId: null, activatedAt: null, expiresAt: null, keyHint: 'NPQR' })
  const dev = await newKey()
  const sk = await newKey()
  const call = (mode: string, email: string) =>
    ctx.call('/v1/key/login', { device: dev, body: { mode, email, key, deviceName: 'PC', tpm: true, devicePublicKey: dev.pub, sessionPublicKey: sk.pub } })
  // Entrar antes de registrar: key ainda sem vínculo.
  let r = await call('login', 'dono@test.dev')
  assert.deepEqual([r.status, r.json.error], [401, 'email_key_nao_vinculados'])
  r = await call('register', 'dono@test.dev')
  assert.equal(r.status, 200)
  // Mesma key de novo no registrar (mesmo dono ou outro e-mail): já vinculada.
  r = await call('register', 'outro@test.dev')
  assert.deepEqual([r.status, r.json.error], [409, 'key_ja_vinculada'])
  r = await call('register', 'dono@test.dev')
  assert.deepEqual([r.status, r.json.error], [409, 'key_ja_vinculada'])
  // Entrar com outro e-mail: recusado; com o dono: entra.
  r = await call('login', 'outro@test.dev')
  assert.deepEqual([r.status, r.json.error], [401, 'email_key_nao_vinculados'])
  r = await call('login', 'dono@test.dev')
  assert.equal(r.status, 200)
  // Modo desconhecido: corpo inválido.
  r = await call('qualquer', 'dono@test.dev')
  assert.equal(r.status, 400)
})

test('E-mail + Key: sem assinatura do dispositivo não entra; PC banido também não', async () => {
  const ctx = await setup()
  const dev = await newKey()
  const sk = await newKey()
  const body = { email: 'x@test.dev', key: 'VLM-ABCD-EFGH-JKLM-NPQR', deviceName: 'PC', tpm: true, devicePublicKey: dev.pub, sessionPublicKey: sk.pub }
  assert.equal((await ctx.call('/v1/key/login', { body })).status, 401)
  ctx.store.deviceBans.add(dev.pub)
  const r = await ctx.call('/v1/key/login', { device: dev, body })
  assert.deepEqual([r.status, r.json.error], [403, 'dispositivo_banido'])
})

test('Sirene/Lightbar é só PRO: FREE recebe recurso_pro no servidor', async () => {
  const ctx = await setup()
  const a = await connected(ctx, 'sirene@test.dev')
  const userId = ctx.store.sessions[0]!.userId
  const sess = { access: a.access, key: a.sk }
  await activateFree(ctx, userId, sess)
  const r = await ctx.call('/v1/tokens/spend', { session: sess, body: { action: 'siren' } })
  assert.deepEqual([r.status, r.json.error], [403, 'recurso_pro'])
  assert.equal((await ctx.call('/v1/tokens', { session: sess })).json.costs.siren, 'pro')
})
