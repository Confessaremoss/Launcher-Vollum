import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { EntitlementRow } from '@vellum/contracts'
import type { AuthPort, AuthTokens, DeviceRecord, PendingRecord, SessionRecord, StorePort } from '@vellum/launcher-api'

const noPersist = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }

function check<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw r.error
  return r.data
}

/** Supabase Auth do lado do servidor. Os tokens do Supabase nunca saem daqui. */
export function supabaseAuth(url: string, publishableKey: string, admin: SupabaseClient): AuthPort {
  const userClient = async (t: AuthTokens) => {
    const c = createClient(url, publishableKey, noPersist)
    const { error } = await c.auth.setSession({ access_token: t.accessToken, refresh_token: t.refreshToken })
    if (error) throw error
    return c
  }
  return {
    async signInWithPassword(email, password) {
      const c = createClient(url, publishableKey, noPersist)
      const { data, error } = await c.auth.signInWithPassword({ email, password })
      if (error || !data.session || !data.user) return { ok: false }
      return {
        ok: true,
        userId: data.user.id,
        email: data.user.email ?? email,
        hasVerifiedMfa: (data.user.factors ?? []).some((f) => f.status === 'verified'),
        tokens: { accessToken: data.session.access_token, refreshToken: data.session.refresh_token },
      }
    },
    async verifyMfa(tokens, code) {
      const c = await userClient(tokens)
      const { data } = await c.auth.mfa.listFactors()
      const factor = data?.totp.find((f) => f.status === 'verified')
      if (!factor) return false
      const { error } = await c.auth.mfa.challengeAndVerify({ factorId: factor.id, code })
      return !error
    },
    async startEnroll(tokens) {
      const c = await userClient(tokens)
      const { data: factors } = await c.auth.mfa.listFactors()
      for (const f of factors?.all ?? []) if (f.status === 'unverified') await c.auth.mfa.unenroll({ factorId: f.id })
      const { data, error } = await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'VELLUM' })
      if (error || !data) return null
      return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret }
    },
    async confirmEnroll(tokens, factorId, code) {
      const c = await userClient(tokens)
      const { error } = await c.auth.mfa.challengeAndVerify({ factorId, code })
      return !error
    },
    async getUser(userId) {
      const { data, error } = await admin.auth.admin.getUserById(userId)
      if (error || !data.user) return null
      return { email: data.user.email ?? '', hasVerifiedMfa: (data.user.factors ?? []).some((f) => f.status === 'verified') }
    },
    async signOut(tokens) {
      await admin.auth.admin.signOut(tokens.accessToken, 'local')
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
    async setSessionAal(id, aal) {
      check(await db.from('launcher_sessions').update({ aal }).eq('id', id))
    },
    async revokeSession(id) {
      check(await db.from('launcher_sessions').update({ revoked_at: new Date().toISOString() }).eq('id', id))
    },
    async revokeOtherSessions(userId, except) {
      check(await db.from('launcher_sessions').update({ revoked_at: new Date().toISOString() }).eq('user_id', userId).neq('id', except).is('revoked_at', null))
    },
    async useNonce(scope, nonce, expiresAt) {
      const { error } = await db.from('launcher_nonces').insert({ scope, nonce, expires_at: expiresAt.toISOString() })
      if (error && (error as { code?: string }).code === '23505') return false
      if (error) throw error
      if (Math.random() < 0.01) await db.rpc('launcher_purge_expired')
      return true
    },
    async createPending(p) {
      const r = check(
        await db
          .from('launcher_pending')
          .insert({ kind: p.kind, user_id: p.userId, device_public_key: p.devicePublicKey, payload_enc: p.payloadEnc, expires_at: iso(p.expiresAt) })
          .select('id')
          .single(),
      )
      return r.id as string
    },
    async getPending(id) {
      const r = check(await db.from('launcher_pending').select('*').eq('id', id).maybeSingle())
      if (!r) return null
      return {
        id: r.id,
        kind: r.kind,
        userId: r.user_id,
        devicePublicKey: r.device_public_key,
        payloadEnc: r.payload_enc,
        attempts: r.attempts,
        expiresAt: Date.parse(r.expires_at),
      } satisfies PendingRecord
    },
    async bumpPendingAttempts(id) {
      return (check(await db.rpc('launcher_bump_pending', { p_id: id })) as number | null) ?? 999
    },
    async deletePending(id) {
      check(await db.from('launcher_pending').delete().eq('id', id))
    },
    async recordLoginAttempt(emailHash, ip, success) {
      check(await db.from('launcher_login_attempts').insert({ email_hash: emailHash, ip, success }))
    },
    async countLoginFailures(emailHash, ip, since) {
      const base = () => db.from('launcher_login_attempts').select('id', { count: 'exact', head: true }).eq('success', false).gte('at', since.toISOString())
      const [byEmail, byIp] = await Promise.all([base().eq('email_hash', emailHash), base().eq('ip', ip)])
      if (byEmail.error) throw byEmail.error
      if (byIp.error) throw byIp.error
      return { byEmail: byEmail.count ?? 0, byIp: byIp.count ?? 0 }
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
