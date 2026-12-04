import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { EntitlementRow } from '@vellum/contracts'
import type { ActivateResult, AuthPort, ConnectRecord, ConsumeResult, DeviceRecord, KeyLoginStatus, LicenseRecord, RedeemResult, SessionRecord, StorePort } from '@vellum/launcher-api'

const noPersist = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }

function check<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw r.error
  return r.data
}

/** Lê o claim `aal` do JWT. Só é chamado DEPOIS de o Supabase Auth validar o token (getUser). */
function aalOf(jwt: string): 'aal1' | 'aal2' {
  try {
    const part = jwt.split('.')[1] ?? ''
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4)))
    return payload.aal === 'aal2' ? 'aal2' : 'aal1'
  } catch {
    return 'aal1'
  }
}

const verifiedMfa = (factors: Array<{ status: string }> | undefined) => (factors ?? []).some((f) => f.status === 'verified')

/** Supabase Auth do lado do servidor (chave secreta). */
export function supabaseAuth(admin: SupabaseClient): AuthPort {
  return {
    async verifyUserJwt(jwt) {
      const { data, error } = await admin.auth.getUser(jwt)
      if (error || !data.user) return null
      return { userId: data.user.id, email: data.user.email ?? '', aal: aalOf(jwt), hasVerifiedMfa: verifiedMfa(data.user.factors) }
    },
    async getUser(userId) {
      const { data, error } = await admin.auth.admin.getUserById(userId)
      if (error || !data.user) return null
      return { email: data.user.email ?? '', hasVerifiedMfa: verifiedMfa(data.user.factors) }
    },
    async createUserByEmail(email) {
      // Conta sem senha (entra no Launcher com E-mail + Key). E-mail marcado como confirmado: quem
      // comprova a posse da conta é a key, que fica presa ao PC.
      const { error } = await admin.auth.admin.createUser({ email, email_confirm: true })
      if (!error) return 'ok'
      return error.code === 'email_exists' || error.status === 422 ? 'exists' : 'error'
    },
  }
}

type SessionRow = {
  id: string
  user_id: string
  device_id: string
  session_public_key: string
  aal: 'aal1' | 'aal2' | 'key'
  access_expires_at: string
  refresh_expires_at: string
  revoked_at: string | null
  devices: { public_key: string; revoked_at: string | null }
}

const SESSION_COLUMNS =
  'id, user_id, device_id, session_public_key, aal, access_expires_at, refresh_expires_at, revoked_at, devices!inner(public_key, revoked_at)'

function toSession(r: SessionRow | null): SessionRecord | null {
  if (!r) return null
  return {
    id: r.id,
    userId: r.user_id,
    deviceId: r.device_id,
    devicePublicKey: r.devices.public_key,
    deviceRevoked: r.devices.revoked_at !== null,
    sessionPublicKey: r.session_public_key,
    aal: r.aal,
    accessExpiresAt: Date.parse(r.access_expires_at),
    refreshExpiresAt: Date.parse(r.refresh_expires_at),
    revoked: r.revoked_at !== null,
  }
}

const iso = (ms: number) => new Date(ms).toISOString()

type ConnectRow = {
  id: string
  user_code: string
  device_public_key: string
  device_name: string
  tpm_backed: boolean
  requester_ip: string | null
  status: ConnectRecord['status']
  user_id: string | null
  approved_aal: 'aal1' | 'aal2' | null
  loopback_port: number | null
  created_at: string
  expires_at: string
  decided_at: string | null
}

const CONNECT_COLUMNS =
  'id, user_code, device_public_key, device_name, tpm_backed, requester_ip, status, user_id, approved_aal, loopback_port, created_at, expires_at, decided_at'

function toConnect(r: ConnectRow | null): ConnectRecord | null {
  if (!r) return null
  return {
    id: r.id,
    userCode: r.user_code,
    devicePublicKey: r.device_public_key,
    deviceName: r.device_name,
    tpm: r.tpm_backed,
    requesterIp: r.requester_ip,
    status: r.status,
    userId: r.user_id,
    approvedAal: r.approved_aal,
    loopbackPort: r.loopback_port,
    createdAt: Date.parse(r.created_at),
    expiresAt: Date.parse(r.expires_at),
    decidedAt: r.decided_at ? Date.parse(r.decided_at) : null,
  }
}

/** Banco com a chave secreta. Toda consulta é filtrada pelo user_id vindo da sessão validada. */
export function supabaseStore(db: SupabaseClient): StorePort {
  return {
    async touchDevice(deviceId, at) {
      await db.from('devices').update({ last_seen_at: at.toISOString() }).eq('id', deviceId).is('revoked_at', null)
    },
    async findSessionByAccessHash(hash) {
      return toSession(check(await db.from('launcher_sessions').select(SESSION_COLUMNS).eq('access_hash', hash).maybeSingle()) as SessionRow | null)
    },
    async findSessionByRefreshHash(hash) {
      return toSession(check(await db.from('launcher_sessions').select(SESSION_COLUMNS).eq('refresh_hash', hash).maybeSingle()) as SessionRow | null)
    },
    async rotateSession(id, n) {
      check(
        await db
          .from('launcher_sessions')
          .update({
            access_hash: n.accessHash,
            refresh_hash: n.refreshHash,
            session_public_key: n.sessionPublicKey,
            access_expires_at: iso(n.accessExpiresAt),
            refresh_expires_at: iso(n.refreshExpiresAt),
          })
          .eq('id', id),
      )
    },
    async revokeSession(id) {
      check(await db.from('launcher_sessions').update({ revoked_at: new Date().toISOString() }).eq('id', id))
    },
    async useNonce(scope, nonce, expiresAt) {
      const { error } = await db.from('launcher_nonces').insert({ scope, nonce, expires_at: expiresAt.toISOString() })
      if (error && (error as { code?: string }).code === '23505') return false
      if (error) throw error
      if (Math.random() < 0.01) await db.rpc('launcher_purge_expired')
      return true
    },
    async createConnect(c, limits) {
      const r = check(
        await db.rpc('launcher_create_connect', {
          p_user_code: c.userCode,
          p_device_code_hash: c.deviceCodeHash,
          p_device_public_key: c.devicePublicKey,
          p_device_name: c.deviceName,
          p_tpm: c.tpm,
          p_ip: c.requesterIp,
          p_port: c.loopbackPort,
          p_expires_at: iso(c.expiresAt),
          p_max_per_ip: limits.maxPerIp,
          p_max_per_key: limits.maxPerKey,
          p_since: limits.since.toISOString(),
        }),
      ) as string
      if (r !== 'ok' && r !== 'limit' && r !== 'collision') throw new Error(`launcher_create_connect: ${r}`)
      return r
    },
    async findConnectByDeviceCodeHash(hash) {
      return toConnect(check(await db.from('launcher_connect_requests').select(CONNECT_COLUMNS).eq('device_code_hash', hash).maybeSingle()) as ConnectRow | null)
    },
    async findConnectByUserCode(code) {
      return toConnect(check(await db.from('launcher_connect_requests').select(CONNECT_COLUMNS).eq('user_code', code).maybeSingle()) as ConnectRow | null)
    },
    async decideConnect(id, d) {
      const r = check(
        await db
          .from('launcher_connect_requests')
          .update({
            status: d.approve ? 'approved' : 'denied',
            user_id: d.userId,
            approved_aal: d.aal,
            approval_hash: d.approvalHash,
            decided_at: new Date().toISOString(),
          })
          .eq('id', id)
          .eq('status', 'pending')
          .gt('expires_at', new Date().toISOString())
          .select('id'),
      )
      return (r?.length ?? 0) > 0
    },
    async consumeConnect(id, approvalHash, t, decidedAfter) {
      const r = check(
        await db.rpc('launcher_consume_connect', {
          p_id: id,
          p_approval_hash: approvalHash,
          p_session_public_key: t.sessionPublicKey,
          p_access_hash: t.accessHash,
          p_refresh_hash: t.refreshHash,
          p_access_expires_at: iso(t.accessExpiresAt),
          p_refresh_expires_at: iso(t.refreshExpiresAt),
          p_decided_after: decidedAfter.toISOString(),
        }),
      ) as { status: string; user_id?: string; device_id?: string; aal?: 'aal1' | 'aal2' }
      if (r.status === 'ok') return { status: 'ok', userId: r.user_id!, deviceId: r.device_id!, aal: r.aal! } satisfies ConsumeResult
      if (r.status === 'invalid' || r.status === 'expired' || r.status === 'revoked') return { status: r.status }
      throw new Error(`launcher_consume_connect: ${r.status}`)
    },
    async recordSiteAttempt(userId, ok) {
      check(await db.from('launcher_site_attempts').insert({ user_id: userId, ok }))
    },
    async countSiteFailures(userId, since) {
      const r = await db.from('launcher_site_attempts').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('ok', false).gte('at', since.toISOString())
      if (r.error) throw r.error
      return r.count ?? 0
    },
    async listEntitlements(userId) {
      const rows = check(
        await db.from('entitlements').select('product_id, starts_at, expires_at, revoked_at, products!inner(kind)').eq('user_id', userId),
      ) as Array<{ product_id: string; starts_at: string; expires_at: string | null; revoked_at: string | null; products: { kind: 'plan' | 'addon' } }>
      return rows.map(
        (r): EntitlementRow => ({ product_id: r.product_id, product_kind: r.products.kind, starts_at: r.starts_at, expires_at: r.expires_at, revoked_at: r.revoked_at }),
      )
    },
    async listDevices(userId) {
      const rows = check(
        await db.from('devices').select('id, name, tpm_backed, created_at, last_seen_at, revoked_at').eq('user_id', userId).order('created_at', { ascending: false }),
      ) as Array<{ id: string; name: string; tpm_backed: boolean; created_at: string; last_seen_at: string | null; revoked_at: string | null }>
      return rows.map(
        (d): DeviceRecord => ({ id: d.id, name: d.name, tpm: d.tpm_backed, createdAt: d.created_at, lastSeenAt: d.last_seen_at, revoked: d.revoked_at !== null }),
      )
    },
    async renameDevice(userId, deviceId, name) {
      const r = check(await db.from('devices').update({ name }).eq('id', deviceId).eq('user_id', userId).is('revoked_at', null).select('id'))
      return (r?.length ?? 0) > 0
    },
    async revokeDevice(userId, deviceId) {
      // O trigger do banco revoga as sessões do dispositivo.
      const r = check(
        await db.from('devices').update({ revoked_at: new Date().toISOString() }).eq('id', deviceId).eq('user_id', userId).is('revoked_at', null).select('id'),
      )
      return (r?.length ?? 0) > 0
    },
    async isDeviceBanned(devicePublicKey) {
      const r = check(await db.from('device_bans').select('public_key').eq('public_key', devicePublicKey).maybeSingle())
      return r != null
    },
    async isBanned(userId) {
      const r = check(await db.from('profiles').select('banned_at').eq('id', userId).maybeSingle()) as { banned_at: string | null } | null
      return r?.banned_at != null
    },
    async listLicenses(userId) {
      const rows = check(
        await db
          .from('licenses')
          .select('id, product_id, status, duration_days, device_id, activated_at, expires_at, key_hint, tokens_mode')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),
      ) as Array<{ id: string; product_id: string; status: LicenseRecord['status']; duration_days: number | null; device_id: string | null; activated_at: string | null; expires_at: string | null; key_hint: string | null; tokens_mode: LicenseRecord['tokensMode'] }>
      return rows.map(
        (l): LicenseRecord => ({
          id: l.id,
          productId: l.product_id,
          status: l.status,
          durationDays: l.duration_days,
          deviceId: l.device_id,
          activatedAt: l.activated_at,
          expiresAt: l.expires_at,
          keyHint: l.key_hint,
          tokensMode: l.tokens_mode ?? 'plan',
        }),
      )
    },
    async activateLicense(userId, deviceId, licenseId) {
      return check(await db.rpc('launcher_activate_license', { p_user: userId, p_device: deviceId, p_license: licenseId })) as ActivateResult
    },
    async spendTokens(userId, action, cost, allowance, periodDays) {
      return check(await db.rpc('launcher_spend_tokens', { p_user: userId, p_action: action, p_cost: cost, p_allowance: allowance, p_period_days: periodDays })) as number
    },
    async spendTokensOnce(userId, action, cost, allowance, periodDays, key) {
      return check(await db.rpc('launcher_spend_tokens_v2', { p_user: userId, p_action: action, p_cost: cost, p_allowance: allowance, p_period_days: periodDays, p_key: key })) as { status: 'ok' | 'replay' | 'insufficient' | 'conflict'; balance?: number; unlimited?: boolean }
    },
    async listTokenLedger(userId, limit) {
      const rows = check(await db.from('token_ledger').select('action, cost, balance_after, created_at').eq('user_id', userId).order('id', { ascending: false }).limit(limit)) as Array<{ action: string; cost: number; balance_after: number; created_at: string }>
      return rows.map((r) => ({ action: r.action, cost: r.cost, balanceAfter: r.balance_after, createdAt: r.created_at }))
    },
    async keyLogin(i) {
      // Com modo: launcher_key_auth confere registrar/entrar no banco e chama o launcher_key_login.
      const r = check(
        await db.rpc(i.mode ? 'launcher_key_auth' : 'launcher_key_login', {
          ...(i.mode ? { p_mode: i.mode } : {}),
          p_email: i.email,
          p_hash: i.keyHash,
          p_public_key: i.devicePublicKey,
          p_device_name: i.deviceName,
          p_tpm: i.tpm,
          p_ip: i.ip,
          p_session_public_key: i.tokens.sessionPublicKey,
          p_access_hash: i.tokens.accessHash,
          p_refresh_hash: i.tokens.refreshHash,
          p_access_expires_at: iso(i.tokens.accessExpiresAt),
          p_refresh_expires_at: iso(i.tokens.refreshExpiresAt),
        }),
      ) as { status: KeyLoginStatus }
      return r.status
    },
    async redeemKey(userId, keyHash) {
      // Uso único ou vários usos, prazo e bloqueio: tudo decidido no banco (launcher_redeem_key).
      return check(await db.rpc('launcher_redeem_key', { p_user: userId, p_hash: keyHash })) as RedeemResult
    },
  }
}
