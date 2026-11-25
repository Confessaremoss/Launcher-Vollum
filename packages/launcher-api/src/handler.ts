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
import { newUserCode, normalizeUserCode } from './codes.ts'
import { hashToken, randomToken } from './crypto.ts'
import type { AuthPort, Clock, ConnectRecord, SessionRecord, SiteUser, StorePort } from './ports.ts'

export type LauncherApiConfig = {
  accessTtlSec: number
  refreshTtlSec: number
  connectTtlSec: number
  pollIntervalSec: number
  nonceTtlSec: number
  maxConnectsPerIp: number
  connectWindowSec: number
  maxBodyBytes: number
}

export const DEFAULT_CONFIG: LauncherApiConfig = {
  accessTtlSec: 15 * 60,
  refreshTtlSec: 30 * 24 * 3600,
  connectTtlSec: 10 * 60,
  pollIntervalSec: 3,
  nonceTtlSec: 5 * 60,
  maxConnectsPerIp: 10,
  connectWindowSec: 15 * 60,
  maxBodyBytes: 16 * 1024,
}

export type LauncherApiDeps = {
  auth: AuthPort
  store: StorePort
  /** URL pública do site, para montar o link de aprovação (ex.: https://vellum.app). */
  siteUrl: string
  clock?: Clock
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
const StartBody = z.object({ deviceName: z.string().trim().min(1).max(40), tpm: z.boolean(), devicePublicKey: publicKey })
const PollBody = z.object({ deviceCode: z.string().min(20).max(100), devicePublicKey: publicKey, sessionPublicKey: publicKey })
const RefreshBody = z.object({ refreshToken: z.string().min(10).max(200), devicePublicKey: publicKey, sessionPublicKey: publicKey })
const LookupBody = z.object({ userCode: z.string().max(20) })
const ApproveBody = z.object({ userCode: z.string().max(20), approve: z.boolean() })

type Signed = { message: string; nonce: string; body: unknown }

export async function createLauncherApi(deps: LauncherApiDeps): Promise<LauncherApi> {
  const cfg = { ...DEFAULT_CONFIG, ...deps.config }
  const clock = deps.clock ?? (() => new Date())
  const { auth, store } = deps
  const siteUrl = new URL(deps.siteUrl)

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

  /** Rotas chamadas pelo SITE (servidor Next) em nome da pessoa logada: Bearer = JWT do Supabase. */
  async function siteUser(req: Request): Promise<SiteUser> {
    const authz = req.headers.get('authorization') ?? ''
    const jwt = authz.startsWith('Bearer ') ? authz.slice(7) : ''
    const user = jwt ? await auth.verifyUserJwt(jwt) : null
    if (!user) fail(401, 'sessao_invalida')
    if (user!.hasVerifiedMfa && user!.aal !== 'aal2') fail(403, 'mfa_obrigatorio')
    return user!
  }

  async function readJson(req: Request): Promise<unknown> {
    const declared = Number(req.headers.get('content-length') ?? '0')
    if (declared > cfg.maxBodyBytes) fail(413, 'requisicao_grande')
    const bytes = new Uint8Array(await req.arrayBuffer())
    if (bytes.length > cfg.maxBodyBytes) fail(413, 'requisicao_grande')
    try {
      return JSON.parse(new TextDecoder().decode(bytes))
    } catch {
      return fail(400, 'requisicao_invalida')
    }
  }

  /** Pedido pendente e dentro do prazo pelo código curto; qualquer outra coisa é o mesmo 404. */
  async function openConnectByCode(raw: string): Promise<ConnectRecord> {
    const code = normalizeUserCode(raw)
    const c = code ? await store.findConnectByUserCode(code) : null
    if (!c || c.status !== 'pending' || c.expiresAt <= nowMs()) fail(404, 'codigo_invalido')
    return c!
  }

  type SiteHandler = (req: Request) => Promise<Response>

  const siteRoutes: Record<string, SiteHandler> = {
    'POST /v1/connect/lookup': async (req) => {
      await siteUser(req)
      const b = bodyOf({ message: '', nonce: '', body: await readJson(req) }, LookupBody)
      const c = await openConnectByCode(b.userCode)
      return json(200, {
        deviceName: c.deviceName,
        tpm: c.tpm,
        requesterIp: c.requesterIp,
        createdAt: new Date(c.createdAt).toISOString(),
      })
    },

    'POST /v1/connect/approve': async (req) => {
      const user = await siteUser(req)
      const b = bodyOf({ message: '', nonce: '', body: await readJson(req) }, ApproveBody)
      const c = await openConnectByCode(b.userCode)
      if (!(await store.decideConnect(c.id, { userId: user.userId, approve: b.approve, aal: user.aal }))) fail(404, 'codigo_invalido')
      return json(200, { ok: true, approved: b.approve })
    },
  }

  type Handler = (req: Request, signed: Signed, ctx: RequestContext) => Promise<Response>

  const routes: Record<string, Handler> = {
    'POST /v1/connect/start': async (req, signed, ctx) => {
      const b = await deviceSigned(req, signed, StartBody)
      const since = new Date(nowMs() - cfg.connectWindowSec * 1000)
      if ((await store.countConnectsFromIp(ctx.ip, since)) >= cfg.maxConnectsPerIp) fail(429, 'muitas_tentativas')
      const deviceCode = randomToken('vld_')
      for (let attempt = 0; attempt < 5; attempt++) {
        const userCode = newUserCode()
        const created = await store.createConnect({
          userCode,
          deviceCodeHash: await hashToken(deviceCode),
          devicePublicKey: b.devicePublicKey,
          deviceName: b.deviceName,
          tpm: b.tpm,
          requesterIp: ctx.ip || null,
          expiresAt: nowMs() + cfg.connectTtlSec * 1000,
        })
        if (created) {
          const verificationUri = new URL('/connect', siteUrl)
          verificationUri.searchParams.set('code', userCode)
          return json(200, {
            deviceCode,
            userCode,
            verificationUri: verificationUri.toString(),
            expiresIn: cfg.connectTtlSec,
            interval: cfg.pollIntervalSec,
          })
        }
      }
      return fail(503, 'tente_de_novo')
    },

    'POST /v1/connect/poll': async (req, signed) => {
      const b = await deviceSigned(req, signed, PollBody)
      const c = await store.findConnectByDeviceCodeHash(await hashToken(b.deviceCode))
      // O código do dispositivo só vale para a chave que o pediu.
      if (!c || c.devicePublicKey !== b.devicePublicKey || c.status === 'consumed') fail(401, 'codigo_invalido')
      const req0 = c!
      if (req0.status === 'denied') return json(200, { status: 'denied' })
      if (req0.status === 'pending') {
        return json(200, { status: req0.expiresAt <= nowMs() ? 'expired' : 'pending' })
      }
      if (req0.expiresAt <= nowMs()) return json(200, { status: 'expired' })
      // approved: consome uma vez só e abre a sessão.
      if (!(await store.consumeConnect(req0.id))) fail(401, 'codigo_invalido')
      const device = await store.upsertDevice(req0.userId!, req0.devicePublicKey, req0.deviceName, req0.tpm)
      if (device.revoked) fail(403, 'dispositivo_revogado')
      await store.revokeSessionsOfDevice(device.id)
      return issueSession(req0.userId!, device.id, b.sessionPublicKey, req0.approvedAal ?? 'aal1')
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

  }

  return async (req, ctx) => {
    try {
      const url = new URL(req.url)
      const site = siteRoutes[`${req.method} ${url.pathname}`]
      if (site) return await site(req)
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
