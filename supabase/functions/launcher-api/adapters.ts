import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { EntitlementRow } from '@vellum/contracts'
import type { AuthPort, ConnectRecord, DeviceRecord, SessionRecord, StorePort } from '@vellum/launcher-api'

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
  }
}

type SessionRow = {
  id: string
  user_id: string
  device_id: string
  session_public_key: string
  aal: 'aal1' | 'aal2'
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
  created_at: string
  expires_at: string
}

const CONNECT_COLUMNS = 'id, user_code, device_public_key, device_name, tpm_backed, requester_ip, status, user_id, approved_aal, created_at, expires_at'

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
    createdAt: Date.parse(r.created_at),
    expiresAt: Date.parse(r.expires_at),
  }
}

/** Banco com a chave secreta. Toda consulta é filtrada pelo user_id vindo da sessão validada. */
export function supabaseStore(db: SupabaseClient): StorePort {
  return {
    async upsertDevice(userId, publicKey, name, tpm) {
      await db.from('devices').upsert({ user_id: userId, public_key: publicKey, name, tpm_backed: tpm }, { onConflict: 'user_id,public_key', ignoreDuplicates: true })
      const d = check(await db.from('devices').select('id, revoked_at').eq('user_id', userId).eq('public_key', publicKey).single())
      return { id: d.id as string, revoked: d.revoked_at !== null }
    },
    async touchDevice(deviceId, at) {
      await db.from('devices').update({ last_seen_at: at.toISOString() }).eq('id', deviceId).is('revoked_at', null)
    },
    async createSession(s) {
      const r = check(
        await db
          .from('launcher_sessions')
          .insert({
            user_id: s.userId,
            device_id: s.deviceId,
            access_hash: s.accessHash,
            refresh_hash: s.refreshHash,
            session_public_key: s.sessionPublicKey,
            aal: s.aal,
            access_expires_at: iso(s.accessExpiresAt),
            refresh_expires_at: iso(s.refreshExpiresAt),
          })
          .select('id')
          .single(),
      )
      return r.id as string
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
    async revokeSessionsOfDevice(deviceId) {
      check(await db.from('launcher_sessions').update({ revoked_at: new Date().toISOString() }).eq('device_id', deviceId).is('revoked_at', null))
    },
    async useNonce(scope, nonce, expiresAt) {
      const { error } = await db.from('launcher_nonces').insert({ scope, nonce, expires_at: expiresAt.toISOString() })
      if (error && (error as { code?: string }).code === '23505') return false
      if (error) throw error
      if (Math.random() < 0.01) await db.rpc('launcher_purge_expired')
      return true
    },
    async createConnect(c) {
      const { error } = await db.from('launcher_connect_requests').insert({
        user_code: c.userCode,
        device_code_hash: c.deviceCodeHash,
        device_public_key: c.devicePublicKey,
        device_name: c.deviceName,
        tpm_backed: c.tpm,
        requester_ip: c.requesterIp,
        expires_at: iso(c.expiresAt),
      })
      if (error && (error as { code?: string }).code === '23505') return false
      if (error) throw error
      return true
    },
    async countConnectsFromIp(ip, since) {
      const r = await db.from('launcher_connect_requests').select('id', { count: 'exact', head: true }).eq('requester_ip', ip).gte('created_at', since.toISOString())
      if (r.error) throw r.error
      return r.count ?? 0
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
          .update({ status: d.approve ? 'approved' : 'denied', user_id: d.userId, approved_aal: d.aal, decided_at: new Date().toISOString() })
          .eq('id', id)
          .eq('status', 'pending')
          .gt('expires_at', new Date().toISOString())
          .select('id'),
      )
      return (r?.length ?? 0) > 0
    },
    async consumeConnect(id) {
      const r = check(await db.from('launcher_connect_requests').update({ status: 'consumed' }).eq('id', id).eq('status', 'approved').select('id'))
      return (r?.length ?? 0) > 0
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
  }
}
