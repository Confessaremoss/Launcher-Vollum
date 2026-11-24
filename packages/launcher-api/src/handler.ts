import {
  activeAddons,
  canonicalRequest,
  DeviceIdInput,
  DeviceRenameInput,
  fromBase64Url,
  resolvePlan,
  sha256Hex,
  SIGNING,
  verifyP256,
} from '@vellum/contracts'
import { z } from 'zod/v4'
import { hashToken, importPendingKey, openJson, randomToken, sealJson } from './crypto.ts'
import type { AuthPort, AuthTokens, Clock, SessionRecord, StorePort } from './ports.ts'

export type LauncherApiConfig = {
  accessTtlSec: number
  refreshTtlSec: number
  pendingTtlSec: number
  nonceTtlSec: number
  maxEmailFailures: number
  maxIpFailures: number
  failureWindowSec: number
  maxBodyBytes: number
  maxCodeAttempts: number
}

export const DEFAULT_CONFIG: LauncherApiConfig = {
  accessTtlSec: 15 * 60,
  refreshTtlSec: 30 * 24 * 3600,
  pendingTtlSec: 5 * 60,
  nonceTtlSec: 5 * 60,
  maxEmailFailures: 5,
  maxIpFailures: 30,
  failureWindowSec: 15 * 60,
  maxBodyBytes: 16 * 1024,
  maxCodeAttempts: 5,
}

export type LauncherApiDeps = {
  auth: AuthPort
  store: StorePort
  pendingKeyBase64: string
  clock?: Clock
  /** Segredo misturado ao hash do e-mail nas tentativas de login. */
  emailPepper?: string
  config?: Partial<LauncherApiConfig>
}

export type RequestContext = { ip: string }
export type LauncherApi = (req: Request, ctx: RequestContext) => Promise<Response>

class HttpError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

const fail = (status: number, code: string): never => {
  throw new HttpError(status, code)
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

const publicKey = z.string().refine((k) => {
  const raw = fromBase64Url(k)
  return raw !== null && raw.length === 65 && raw[0] === 4
}, 'chave inválida')
const email = z.string().trim().toLowerCase().pipe(z.email().max(254))
const code = z.string().regex(/^\d{6}$/)

const LoginBody = z.object({
  email,
  password: z.string().min(1).max(128),
  deviceName: z.string().trim().min(1).max(40),
  tpm: z.boolean(),
  devicePublicKey: publicKey,
  sessionPublicKey: publicKey,
})
const MfaBody = z.object({ pendingId: z.uuid(), code, devicePublicKey: publicKey, sessionPublicKey: publicKey })
const RefreshBody = z.object({ refreshToken: z.string().min(10).max(200), devicePublicKey: publicKey, sessionPublicKey: publicKey })
const EnrollStartBody = z.object({ password: z.string().min(1).max(128) })
const EnrollConfirmBody = z.object({ pendingId: z.uuid(), code })

type LoginPayload = { tokens: AuthTokens; deviceName: string; tpm: boolean }
type EnrollPayload = { tokens: AuthTokens; factorId: string }

type Signed = { message: string; nonce: string; body: unknown }

export async function createLauncherApi(deps: LauncherApiDeps): Promise<LauncherApi> {
  const cfg = { ...DEFAULT_CONFIG, ...deps.config }
  const clock = deps.clock ?? (() => new Date())
  const { auth, store } = deps
  const pendingKey = await importPendingKey(deps.pendingKeyBase64)
  const pepper = deps.emailPepper ?? ''

  const nowMs = () => clock().getTime()

  async function readSigned(req: Request, path: string): Promise<Signed> {
    const declared = Number(req.headers.get('content-length') ?? '0')
    if (declared > cfg.maxBodyBytes) fail(413, 'requisicao_grande')
    const bytes = new Uint8Array(await req.arrayBuffer())
    if (bytes.length > cfg.maxBodyBytes) fail(413, 'requisicao_grande')

    const ts = Number(req.headers.get(SIGNING.timestamp))
    const nonce = req.headers.get(SIGNING.nonce) ?? ''
    if (!Number.isSafeInteger(ts) || Math.abs(nowMs() / 1000 - ts) > SIGNING.windowSeconds) fail(401, 'assinatura_invalida')
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(nonce)) fail(401, 'assinatura_invalida')

    const text = new TextDecoder().decode(bytes)
    const message = canonicalRequest({ method: req.method, path, timestamp: ts, nonce, bodySha256: await sha256Hex(bytes) })
    let body: unknown = undefined
    if (text.length > 0) {
      try {
        body = JSON.parse(text)
      } catch {
        fail(400, 'requisicao_invalida')
      }
    }
    return { message, nonce, body }
  }

  async function consumeNonce(scope: string, nonce: string) {
    if (!(await store.useNonce(scope, nonce, new Date(nowMs() + cfg.nonceTtlSec * 1000)))) fail(401, 'assinatura_invalida')
  }

  /** Rotas do dispositivo: assinadas pela chave do TPM informada no corpo. */
  async function deviceSigned<T>(req: Request, signed: Signed, schema: z.ZodType<T & { devicePublicKey: string }>): Promise<T & { devicePublicKey: string }> {
    const parsed = schema.safeParse(signed.body)
    if (!parsed.success) fail(400, 'requisicao_invalida')
    const data = parsed.data as T & { devicePublicKey: string }
    const sig = req.headers.get(SIGNING.deviceSignature) ?? ''
    if (!(await verifyP256(data.devicePublicKey, sig, signed.message))) fail(401, 'assinatura_invalida')
    await consumeNonce(`d:${data.devicePublicKey}`, signed.nonce)
    return data
  }

  /** Rotas de sessão: Bearer opaco + assinatura da chave de sessão (efêmera, em memória no Launcher). */
  async function sessionSigned(req: Request, signed: Signed): Promise<SessionRecord> {
    const authz = req.headers.get('authorization') ?? ''
    const token = authz.startsWith('Bearer ') ? authz.slice(7) : ''
    if (!token.startsWith('vla_')) fail(401, 'sessao_invalida')
    const session = await store.findSessionByAccessHash(await hashToken(token))
    if (!session || session.revoked || session.deviceRevoked) fail(401, 'sessao_invalida')
    const s = session as SessionRecord
    const sig = req.headers.get(SIGNING.sessionSignature) ?? ''
    if (!(await verifyP256(s.sessionPublicKey, sig, signed.message))) fail(401, 'assinatura_invalida')
    if (s.accessExpiresAt <= nowMs()) fail(401, 'sessao_expirada')
    await consumeNonce(`s:${s.id}`, signed.nonce)
    await store.touchDevice(s.deviceId, clock())
    return s
  }

  function bodyOf<T>(signed: Signed, schema: z.ZodType<T>): T {
    const parsed = schema.safeParse(signed.body)
    if (!parsed.success) fail(400, 'requisicao_invalida')
    return (parsed as { data: T }).data
  }

  async function issueSession(userId: string, deviceId: string, sessionPublicKey: string, aal: 'aal1' | 'aal2') {
    const accessToken = randomToken('vla_')
    const refreshToken = randomToken('vlr_')
    await store.createSession({
      userId,
      deviceId,
      sessionPublicKey,
      aal,
      accessHash: await hashToken(accessToken),
      refreshHash: await hashToken(refreshToken),
      accessExpiresAt: nowMs() + cfg.accessTtlSec * 1000,
      refreshExpiresAt: nowMs() + cfg.refreshTtlSec * 1000,
    })
    return json(200, { status: 'ok', accessToken, refreshToken, accessExpiresIn: cfg.accessTtlSec, refreshExpiresIn: cfg.refreshTtlSec })
  }

  async function checkRateLimit(emailHash: string, ip: string) {
    const since = new Date(nowMs() - cfg.failureWindowSec * 1000)
    const f = await store.countLoginFailures(emailHash, ip, since)
    if (f.byEmail >= cfg.maxEmailFailures || f.byIp >= cfg.maxIpFailures) fail(429, 'muitas_tentativas')
  }

  async function passwordCheck(emailAddr: string, password: string, ip: string) {
    const emailHash = await sha256Hex(`${pepper}:${emailAddr}`)
    await checkRateLimit(emailHash, ip)
    const r = await auth.signInWithPassword(emailAddr, password)
    await store.recordLoginAttempt(emailHash, ip, r.ok)
    if (!r.ok) fail(401, 'credenciais_invalidas')
    return r as Extract<typeof r, { ok: true }>
  }

  async function takePending<T>(id: string, kind: 'login_mfa' | 'mfa_enroll', devicePublicKey: string, userId?: string) {
    const p = await store.getPending(id)
    if (!p || p.kind !== kind || p.devicePublicKey !== devicePublicKey || (userId && p.userId !== userId)) fail(401, 'codigo_invalido')
    const pending = p!
    if (pending.expiresAt <= nowMs() || pending.attempts >= cfg.maxCodeAttempts) {
      await store.deletePending(pending.id)
      fail(401, 'codigo_invalido')
    }
    const payload = await openJson<T>(pendingKey, pending.payloadEnc)
    if (!payload) fail(401, 'codigo_invalido')
    return { pending, payload: payload as T }
  }

  async function wrongCode(pendingId: string): Promise<never> {
    const attempts = await store.bumpPendingAttempts(pendingId)
    if (attempts >= cfg.maxCodeAttempts) await store.deletePending(pendingId)
    return fail(401, 'codigo_invalido')
  }

  type Handler = (req: Request, signed: Signed, ctx: RequestContext) => Promise<Response>

  const routes: Record<string, Handler> = {
    'POST /v1/auth/login': async (req, signed, ctx) => {
      const b = await deviceSigned(req, signed, LoginBody)
      const r = await passwordCheck(b.email, b.password, ctx.ip)
      const device = await store.upsertDevice(r.userId, b.devicePublicKey, b.deviceName, b.tpm)
      if (device.revoked) {
        await auth.signOut(r.tokens)
        fail(403, 'dispositivo_revogado')
      }
      if (r.hasVerifiedMfa) {
        const payload: LoginPayload = { tokens: r.tokens, deviceName: b.deviceName, tpm: b.tpm }
        const pendingId = await store.createPending({
          kind: 'login_mfa',
          userId: r.userId,
          devicePublicKey: b.devicePublicKey,
          payloadEnc: await sealJson(pendingKey, payload),
          expiresAt: nowMs() + cfg.pendingTtlSec * 1000,
        })
        return json(200, { status: 'mfa_required', pendingId })
      }
      await auth.signOut(r.tokens)
      return issueSession(r.userId, device.id, b.sessionPublicKey, 'aal1')
    },

    'POST /v1/auth/mfa': async (req, signed) => {
      const b = await deviceSigned(req, signed, MfaBody)
      const { pending, payload } = await takePending<LoginPayload>(b.pendingId, 'login_mfa', b.devicePublicKey)
      if (!(await auth.verifyMfa(payload.tokens, b.code))) return wrongCode(pending.id)
      await store.deletePending(pending.id)
      await auth.signOut(payload.tokens)
      const device = await store.upsertDevice(pending.userId, b.devicePublicKey, payload.deviceName, payload.tpm)
      if (device.revoked) fail(403, 'dispositivo_revogado')
      return issueSession(pending.userId, device.id, b.sessionPublicKey, 'aal2')
    },

    'POST /v1/session/refresh': async (req, signed) => {
      const b = await deviceSigned(req, signed, RefreshBody)
      const s = await store.findSessionByRefreshHash(await hashToken(b.refreshToken))
      if (!s || s.revoked || s.deviceRevoked || s.refreshExpiresAt <= nowMs() || s.devicePublicKey !== b.devicePublicKey) {
        fail(401, 'sessao_invalida')
      }
      const accessToken = randomToken('vla_')
      const refreshToken = randomToken('vlr_')
      await store.rotateSession(s!.id, {
        accessHash: await hashToken(accessToken),
        refreshHash: await hashToken(refreshToken),
        sessionPublicKey: b.sessionPublicKey,
        accessExpiresAt: nowMs() + cfg.accessTtlSec * 1000,
        refreshExpiresAt: nowMs() + cfg.refreshTtlSec * 1000,
      })
      return json(200, { status: 'ok', accessToken, refreshToken, accessExpiresIn: cfg.accessTtlSec, refreshExpiresIn: cfg.refreshTtlSec })
    },

    'POST /v1/session/logout': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      await store.revokeSession(s.id)
      return json(200, { ok: true })
    },

    'GET /v1/me': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      const user = await auth.getUser(s.userId)
      if (!user) fail(401, 'sessao_invalida')
      const now = clock()
      const rows = await store.listEntitlements(s.userId)
      const device = (await store.listDevices(s.userId)).find((d) => d.id === s.deviceId)
      return json(200, {
        email: user!.email,
        plan: resolvePlan(rows, now),
        addons: activeAddons(rows, now),
        mfaEnabled: user!.hasVerifiedMfa,
        device: { id: s.deviceId, name: device?.name ?? '' },
      })
    },

    'GET /v1/devices': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      const devices = await store.listDevices(s.userId)
      return json(200, { devices: devices.map((d) => ({ ...d, current: d.id === s.deviceId })) })
    },

    'POST /v1/devices/rename': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      const parsed = DeviceRenameInput.safeParse(signed.body)
      if (!parsed.success) fail(400, 'requisicao_invalida')
      const { deviceId, name } = parsed.data!
      if (!(await store.renameDevice(s.userId, deviceId, name))) fail(404, 'nao_encontrado')
      return json(200, { ok: true })
    },

    'POST /v1/devices/revoke': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      const parsed = DeviceIdInput.safeParse(signed.body)
      if (!parsed.success) fail(400, 'requisicao_invalida')
      if (!(await store.revokeDevice(s.userId, parsed.data!.deviceId))) fail(404, 'nao_encontrado')
      return json(200, { ok: true })
    },

    'POST /v1/mfa/enroll/start': async (req, signed, ctx) => {
      const s = await sessionSigned(req, signed)
      const b = bodyOf(signed, EnrollStartBody)
      const user = await auth.getUser(s.userId)
      if (!user) fail(401, 'sessao_invalida')
      if (user!.hasVerifiedMfa) fail(409, 'mfa_ja_ativo')
      const r = await passwordCheck(user!.email, b.password, ctx.ip)
      const enroll = await auth.startEnroll(r.tokens)
      if (!enroll) {
        await auth.signOut(r.tokens)
        fail(502, 'falha_mfa')
      }
      const payload: EnrollPayload = { tokens: r.tokens, factorId: enroll!.factorId }
      const pendingId = await store.createPending({
        kind: 'mfa_enroll',
        userId: s.userId,
        devicePublicKey: s.devicePublicKey,
        payloadEnc: await sealJson(pendingKey, payload),
        expiresAt: nowMs() + cfg.pendingTtlSec * 1000,
      })
      return json(200, { pendingId, qr: enroll!.qr, secret: enroll!.secret })
    },

    'POST /v1/mfa/enroll/confirm': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      const b = bodyOf(signed, EnrollConfirmBody)
      const { pending, payload } = await takePending<EnrollPayload>(b.pendingId, 'mfa_enroll', s.devicePublicKey, s.userId)
      if (!(await auth.confirmEnroll(payload.tokens, payload.factorId, b.code))) return wrongCode(pending.id)
      await store.deletePending(pending.id)
      await auth.signOut(payload.tokens)
      await store.setSessionAal(s.id, 'aal2')
      await store.revokeOtherSessions(s.userId, s.id)
      return json(200, { ok: true })
    },
  }

  return async (req, ctx) => {
    try {
      const url = new URL(req.url)
      const handler = routes[`${req.method} ${url.pathname}`]
      if (!handler) return json(404, { error: 'nao_encontrado' })
      const signed = await readSigned(req, url.pathname + url.search)
      return await handler(req, signed, ctx)
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { error: e.code })
      return json(500, { error: 'erro_interno' })
    }
  }
}
