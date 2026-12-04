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
import { newUserCode, normalizeLicenseKey, normalizeUserCode } from './codes.ts'
import { hashToken, randomToken } from './crypto.ts'
import { FREE_ALLOWANCE, FREE_PERIOD_DAYS, isTokenAction, TOKEN_COSTS } from './tokens.ts'
import type { EntitlementRow } from '@vellum/contracts'
import type { AuthPort, Clock, ConnectRecord, LicenseRecord, SessionRecord, SiteUser, StorePort } from './ports.ts'

export type LauncherApiConfig = {
  accessTtlSec: number
  refreshTtlSec: number
  connectTtlSec: number
  /** Depois de aprovado, quanto tempo o Launcher tem para trazer a confirmação do loopback. */
  approvalGraceSec: number
  pollIntervalSec: number
  nonceTtlSec: number
  maxConnectsPerIp: number
  maxConnectsPerKey: number
  connectWindowSec: number
  maxSiteFailures: number
  siteFailureWindowSec: number
  maxBodyBytes: number
}

export const DEFAULT_CONFIG: LauncherApiConfig = {
  accessTtlSec: 15 * 60,
  refreshTtlSec: 30 * 24 * 3600,
  connectTtlSec: 10 * 60,
  approvalGraceSec: 2 * 60,
  pollIntervalSec: 3,
  nonceTtlSec: 5 * 60,
  maxConnectsPerIp: 10,
  maxConnectsPerKey: 5,
  connectWindowSec: 15 * 60,
  maxSiteFailures: 10,
  siteFailureWindowSec: 10 * 60,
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

/** Mostra só o começo do IP na tela de aprovação (o suficiente para notar um país/provedor estranho). */
export function maskIp(ip: string | null): string | null {
  if (!ip) return null
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return ip.split('.').slice(0, 2).join('.') + '.x.x'
  if (ip.includes(':')) return ip.split(':').slice(0, 2).join(':') + ':…'
  return null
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
// Nome informado pelo PC: só letras, números, espaço e - _ . (sem caracteres de controle/bidi que enganem na tela de aprovação).
const deviceName = z.string().trim().min(1).max(40).regex(/^[\p{L}\p{N} ._-]+$/u)
const StartBody = z.object({ deviceName, tpm: z.boolean(), devicePublicKey: publicKey, loopbackPort: z.number().int().min(1024).max(65535) })
const PollBody = z.object({
  deviceCode: z.string().min(20).max(100),
  devicePublicKey: publicKey,
  sessionPublicKey: publicKey,
  approvalToken: z.string().regex(/^vlc_[A-Za-z0-9_-]{20,100}$/).optional(),
})
const RefreshBody = z.object({ refreshToken: z.string().min(10).max(200), devicePublicKey: publicKey, sessionPublicKey: publicKey })
const LicenseIdBody = z.object({ licenseId: z.uuid() })
const RedeemBody = z.object({ key: z.string().min(10).max(40) })
const SpendBody = z.object({ action: z.string().max(20), idempotencyKey: z.uuid().optional() }).strict()
const ACTIVATE_ERRORS: Record<string, [number, string]> = {
  not_found: [404, 'nao_encontrado'],
  other_device: [409, 'licenca_em_outro_pc'],
  expired: [410, 'licenca_vencida'],
  banned: [403, 'conta_banida'],
  free_used: [409, 'key_free_ja_usada'],
  device_banned: [403, 'dispositivo_banido'],
  used_on_pc: [409, 'key_ja_usada_neste_pc'],
}
const KeyLoginBody = z.object({
  mode: z.enum(['register', 'login']).optional(),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  key: z.string().min(10).max(40),
  deviceName,
  tpm: z.boolean(),
  devicePublicKey: publicKey,
  sessionPublicKey: publicKey,
})
const KEY_LOGIN_ERRORS: Record<string, [number, string]> = {
  invalid: [401, 'email_ou_key_invalidos'],
  limit: [429, 'muitas_tentativas'],
  account_has_keys: [409, 'conta_ja_tem_key'],
  other_device: [409, 'licenca_em_outro_pc'],
  expired: [410, 'licenca_vencida'],
  key_expired: [410, 'key_vencida'],
  used_up: [409, 'key_esgotada'],
  free_used: [409, 'key_free_ja_usada'],
  used_on_pc: [409, 'key_ja_usada_neste_pc'],
  banned: [403, 'conta_banida'],
  device_banned: [403, 'dispositivo_banido'],
  already_linked: [409, 'key_ja_vinculada'],
  not_linked: [401, 'email_key_nao_vinculados'],
}
const REDEEM_ERRORS: Record<string, [number, string]> = {
  expired: [410, 'key_vencida'],
  used_up: [409, 'key_esgotada'],
  already: [409, 'key_ja_resgatada'],
  banned: [403, 'conta_banida'],
}

const LookupBody = z.object({ userCode: z.string().max(20) })
const ApproveBody = z.object({ userCode: z.string().max(20), approve: z.boolean() })

/** Licenças ativas neste PC viram linhas de plano (o prazo começa na ativação). */
function licenseRows(list: LicenseRecord[], deviceId: string): EntitlementRow[] {
  return list
    .filter((l) => l.status === 'available' && l.deviceId === deviceId && l.activatedAt !== null)
    .map((l) => ({ product_id: l.productId, product_kind: 'plan', starts_at: l.activatedAt!, expires_at: l.expiresAt, revoked_at: null }))
}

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
    if (await store.isDeviceBanned(data.devicePublicKey)) fail(403, 'dispositivo_banido')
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
    if (await store.isBanned(s.userId)) {
      await store.revokeSession(s.id)
      fail(403, 'conta_banida')
    }
    if (await store.isDeviceBanned(s.devicePublicKey)) {
      await store.revokeSession(s.id)
      fail(403, 'dispositivo_banido')
    }
    await store.touchDevice(s.deviceId, clock())
    return s
  }

  function bodyOf<T>(signed: Signed, schema: z.ZodType<T>): T {
    const parsed = schema.safeParse(signed.body)
    if (!parsed.success) fail(400, 'requisicao_invalida')
    return (parsed as { data: T }).data
  }



  /** Rotas chamadas pelo SITE (servidor Next) em nome da pessoa logada: Bearer = JWT do Supabase. */
  async function siteUser(req: Request): Promise<SiteUser> {
    const authz = req.headers.get('authorization') ?? ''
    const jwt = authz.startsWith('Bearer ') ? authz.slice(7) : ''
    const user = jwt ? await auth.verifyUserJwt(jwt) : null
    if (!user) fail(401, 'sessao_invalida')
    if (user!.hasVerifiedMfa && user!.aal !== 'aal2') fail(403, 'mfa_obrigatorio')
    if (await store.isBanned(user!.userId)) fail(403, 'conta_banida')
    return user!
  }

  /** Plano efetivo neste PC: o da conta + licenças presas a este dispositivo. */
  async function planOf(s: SessionRecord) {
    const rows = [...(await store.listEntitlements(s.userId)), ...licenseRows(await store.listLicenses(s.userId), s.deviceId)]
    return resolvePlan(rows, clock())
  }

  /**
   * Keys FREE ativadas NESTE PC (HWID): `free` = tem tokens; `unlimited` = alguma key com tokens ∞.
   * Sem key grátis no PC o FREE não tem tokens.
   */
  async function keyState(s: SessionRecord) {
    const now = nowMs()
    const active = (await store.listLicenses(s.userId)).filter(
      (l) => l.productId === 'free' && l.status === 'available' && l.deviceId === s.deviceId && l.activatedAt !== null && (l.expiresAt === null || Date.parse(l.expiresAt) > now),
    )
    return { free: active.length > 0, unlimited: active.some((l) => l.tokensMode === 'unlimited') }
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

  /**
   * Pedido pendente e dentro do prazo pelo código curto; qualquer outra coisa é o mesmo 404.
   * Erros contam no limite por pessoa (contra adivinhar códigos dos outros).
   */
  async function openConnectByCode(user: SiteUser, raw: string): Promise<ConnectRecord> {
    const since = new Date(nowMs() - cfg.siteFailureWindowSec * 1000)
    if ((await store.countSiteFailures(user.userId, since)) >= cfg.maxSiteFailures) fail(429, 'muitas_tentativas')
    const code = normalizeUserCode(raw)
    const c = code ? await store.findConnectByUserCode(code) : null
    if (!c || c.status !== 'pending' || c.expiresAt <= nowMs()) {
      await store.recordSiteAttempt(user.userId, false)
      fail(404, 'codigo_invalido')
    }
    return c!
  }

  type SiteHandler = (req: Request) => Promise<Response>

  const siteRoutes: Record<string, SiteHandler> = {
    'POST /v1/connect/lookup': async (req) => {
      const user = await siteUser(req)
      const b = bodyOf({ message: '', nonce: '', body: await readJson(req) }, LookupBody)
      const c = await openConnectByCode(user, b.userCode)
      return json(200, {
        deviceName: c.deviceName,
        tpm: c.tpm,
        requesterIp: maskIp(c.requesterIp),
        createdAt: new Date(c.createdAt).toISOString(),
      })
    },

    'POST /v1/connect/approve': async (req) => {
      const user = await siteUser(req)
      const b = bodyOf({ message: '', nonce: '', body: await readJson(req) }, ApproveBody)
      const c = await openConnectByCode(user, b.userCode)
      // A confirmação vai só para o loopback do PC onde o navegador está. Num link de golpe, ela cai no PC da vítima
      // (onde não há o pedido do golpista) e o Launcher do golpista nunca a recebe.
      const approvalToken = b.approve ? randomToken('vlc_') : null
      const decided = await store.decideConnect(c.id, {
        userId: user.userId,
        approve: b.approve,
        aal: user.aal,
        approvalHash: approvalToken ? await hashToken(approvalToken) : null,
      })
      if (!decided) fail(404, 'codigo_invalido')
      await store.recordSiteAttempt(user.userId, true)
      if (!approvalToken || !c.loopbackPort) return json(200, { ok: true, approved: false })
      const redirect = new URL(`http://127.0.0.1:${c.loopbackPort}/callback`)
      redirect.searchParams.set('token', approvalToken)
      return json(200, { ok: true, approved: true, redirect: redirect.toString() })
    },
  }

  type Handler = (req: Request, signed: Signed, ctx: RequestContext) => Promise<Response>

  const routes: Record<string, Handler> = {
    'POST /v1/connect/start': async (req, signed, ctx) => {
      const b = await deviceSigned(req, signed, StartBody)
      const limits = { maxPerIp: cfg.maxConnectsPerIp, maxPerKey: cfg.maxConnectsPerKey, since: new Date(nowMs() - cfg.connectWindowSec * 1000) }
      const deviceCode = randomToken('vld_')
      for (let attempt = 0; attempt < 5; attempt++) {
        const userCode = newUserCode()
        const created = await store.createConnect(
          {
            userCode,
            deviceCodeHash: await hashToken(deviceCode),
            devicePublicKey: b.devicePublicKey,
            deviceName: b.deviceName,
            tpm: b.tpm,
            requesterIp: ctx.ip || null,
            loopbackPort: b.loopbackPort,
            expiresAt: nowMs() + cfg.connectTtlSec * 1000,
          },
          limits,
        )
        if (created === 'limit') fail(429, 'muitas_tentativas')
        if (created === 'ok') {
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
      // approved: vale até approvalGraceSec depois da decisão, e só com a confirmação vinda do loopback.
      const decidedAfter = new Date(nowMs() - cfg.approvalGraceSec * 1000)
      if ((req0.decidedAt ?? 0) < decidedAfter.getTime()) return json(200, { status: 'expired' })
      if (!b.approvalToken) return json(200, { status: 'pending' })
      const accessToken = randomToken('vla_')
      const refreshToken = randomToken('vlr_')
      const r = await store.consumeConnect(
        req0.id,
        await hashToken(b.approvalToken),
        {
          sessionPublicKey: b.sessionPublicKey,
          accessHash: await hashToken(accessToken),
          refreshHash: await hashToken(refreshToken),
          accessExpiresAt: nowMs() + cfg.accessTtlSec * 1000,
          refreshExpiresAt: nowMs() + cfg.refreshTtlSec * 1000,
        },
        decidedAfter,
      )
      if (r.status === 'expired') return json(200, { status: 'expired' })
      if (r.status === 'revoked') fail(403, 'dispositivo_revogado')
      if (r.status !== 'ok') fail(401, 'codigo_invalido')
      return json(200, { status: 'ok', accessToken, refreshToken, accessExpiresIn: cfg.accessTtlSec, refreshExpiresIn: cfg.refreshTtlSec })
    },

    // Entrar com E-mail + Key (sem senha). A key é a credencial e fica presa a este PC: o banco confere
    // tudo numa transação (dono, resgate, ativação no HWID, sessão) e limita as tentativas.
    'POST /v1/key/login': async (req, signed, ctx) => {
      const b = await deviceSigned(req, signed, KeyLoginBody)
      const key = normalizeLicenseKey(b.key) ?? fail(401, 'email_ou_key_invalidos')
      const accessToken = randomToken('vla_')
      const refreshToken = randomToken('vlr_')
      const input = {
        mode: b.mode,
        email: b.email,
        keyHash: await hashToken(key),
        devicePublicKey: b.devicePublicKey,
        deviceName: b.deviceName,
        tpm: b.tpm,
        ip: ctx.ip || null,
        tokens: {
          sessionPublicKey: b.sessionPublicKey,
          accessHash: await hashToken(accessToken),
          refreshHash: await hashToken(refreshToken),
          accessExpiresAt: nowMs() + cfg.accessTtlSec * 1000,
          refreshExpiresAt: nowMs() + cfg.refreshTtlSec * 1000,
        },
      }
      let r = await store.keyLogin(input)
      if (r === 'new_account') {
        // Primeira entrada com uma key sem dono: cria a conta (só e-mail) e tenta de novo.
        if ((await auth.createUserByEmail(b.email)) === 'error') fail(503, 'tente_de_novo')
        r = await store.keyLogin(input)
        if (r === 'new_account') fail(503, 'tente_de_novo')
      }
      if (r !== 'ok') fail(...(KEY_LOGIN_ERRORS[r] ?? [401, 'email_ou_key_invalidos']))
      return json(200, { status: 'ok', accessToken, refreshToken, accessExpiresIn: cfg.accessTtlSec, refreshExpiresIn: cfg.refreshTtlSec })
    },

    'POST /v1/session/refresh': async (req, signed) => {
      const b = await deviceSigned(req, signed, RefreshBody)
      const s = await store.findSessionByRefreshHash(await hashToken(b.refreshToken))
      if (!s || s.revoked || s.deviceRevoked || s.refreshExpiresAt <= nowMs() || s.devicePublicKey !== b.devicePublicKey) {
        fail(401, 'sessao_invalida')
      }
      // Quem ativou MFA depois de conectar precisa conectar de novo (a sessão foi aprovada sem MFA).
      if (s!.aal === 'aal1' && (await auth.getUser(s!.userId))?.hasVerifiedMfa) {
        await store.revokeSession(s!.id)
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

    'GET /v1/tokens': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      const plan = await planOf(s)
      if (plan !== 'free') return json(200, { plan, unlimited: true, balance: null, allowance: null, watermark: false, costs: TOKEN_COSTS })
      // FREE com tokens ilimitados (key ∞ neste PC ou liberado pelo admin): sem contagem, mas com marca d'água.
      const unlimited = { plan, unlimited: true, balance: null, allowance: null, watermark: true, needsKey: false, costs: TOKEN_COSTS }
      const k = await keyState(s)
      if (k.unlimited) return json(200, unlimited)
      const w = await store.spendTokensOnce(s.userId, 'raw', 0, FREE_ALLOWANCE, FREE_PERIOD_DAYS, null)
      if (w.unlimited) return json(200, unlimited)
      if (!k.free) return json(200, { plan, unlimited: false, balance: 0, allowance: 0, watermark: true, needsKey: true, costs: TOKEN_COSTS })
      return json(200, { plan, unlimited: false, balance: w.balance ?? 0, allowance: FREE_ALLOWANCE, watermark: true, needsKey: false, costs: TOKEN_COSTS })
    },

    'GET /v1/tokens/history': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      return json(200, { entries: await store.listTokenLedger(s.userId, 50) })
    },

    // O Launcher (núcleo Rust) chama depois de gerar o arquivo e antes de gravá-lo; o custo é decidido
    // só aqui (o cliente manda a ação, nunca o preço). Idempotency-Key evita débito duplo em retry.
    'POST /v1/tokens/spend': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      const b = bodyOf(signed, SpendBody)
      if (!isTokenAction(b.action)) fail(400, 'requisicao_invalida')
      const plan = await planOf(s)
      if (plan !== 'free') return json(200, { plan, unlimited: true, balance: null, allowance: null, watermark: false })
      const cost = TOKEN_COSTS[b.action as keyof typeof TOKEN_COSTS]
      if (cost === 'pro') fail(403, 'recurso_pro')
      const unlimited = { plan, unlimited: true, balance: null, allowance: null, watermark: true, cost: 0 }
      const k = await keyState(s)
      if (k.unlimited) return json(200, unlimited)
      if (!k.free) {
        const w = await store.spendTokensOnce(s.userId, 'raw', 0, FREE_ALLOWANCE, FREE_PERIOD_DAYS, null)
        if (w.unlimited) return json(200, unlimited)
        if (cost !== 0) fail(403, 'key_free_necessaria')
        return json(200, { plan, unlimited: false, balance: 0, allowance: 0, watermark: true, cost: 0, needsKey: true })
      }
      const r = await store.spendTokensOnce(s.userId, b.action, cost as number, FREE_ALLOWANCE, FREE_PERIOD_DAYS, b.idempotencyKey ?? null)
      if (r.unlimited) return json(200, unlimited)
      if (r.status === 'conflict') fail(409, 'idempotencia_conflito')
      if (r.status === 'insufficient') fail(402, 'sem_tokens')
      return json(200, { plan, unlimited: false, balance: r.balance, allowance: FREE_ALLOWANCE, watermark: true, cost, replay: r.status === 'replay' })
    },

    'GET /v1/me': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      const user = await auth.getUser(s.userId)
      if (!user) fail(401, 'sessao_invalida')
      const now = clock()
      // Plano = o da conta (concedido pelo admin) + as licenças presas a ESTE PC (HWID).
      const rows = [...(await store.listEntitlements(s.userId)), ...licenseRows(await store.listLicenses(s.userId), s.deviceId)]
      const device = (await store.listDevices(s.userId)).find((d) => d.id === s.deviceId)
      return json(200, {
        email: user!.email,
        plan: resolvePlan(rows, now),
        addons: activeAddons(rows, now),
        mfaEnabled: user!.hasVerifiedMfa,
        device: { id: s.deviceId, name: device?.name ?? '' },
      })
    },

    'GET /v1/licenses': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      const list = await store.listLicenses(s.userId)
      return json(200, {
        licenses: list
          .filter((l) => l.status === 'available' || l.status === 'pending')
          .map((l) => ({
            id: l.id,
            plan: l.productId,
            status: l.status,
            durationDays: l.durationDays,
            expiresAt: l.expiresAt,
            keyHint: l.keyHint,
            expired: l.expiresAt !== null && Date.parse(l.expiresAt) <= nowMs(),
            where: l.deviceId === null ? 'none' : l.deviceId === s.deviceId ? 'this' : 'other',
          })),
      })
    },

    'POST /v1/licenses/activate': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      const b = bodyOf(signed, LicenseIdBody)
      const r = await store.activateLicense(s.userId, s.deviceId, b.licenseId)
      if (r !== 'ok') fail(...ACTIVATE_ERRORS[r]!)
      return json(200, { ok: true })
    },

    'POST /v1/licenses/redeem': async (req, signed) => {
      const s = await sessionSigned(req, signed)
      const b = bodyOf(signed, RedeemBody)
      const key = normalizeLicenseKey(b.key) ?? fail(404, 'key_invalida')
      const r = await store.redeemKey(s.userId, await hashToken(key))
      if (r !== 'ok') fail(...(REDEEM_ERRORS[r] ?? [404, 'key_invalida']))
      return json(200, { ok: true })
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
