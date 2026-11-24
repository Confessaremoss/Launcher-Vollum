import type { EntitlementRow } from '@vellum/contracts'
import type { AuthPort, AuthTokens, DeviceRecord, NewSession, PendingRecord, SessionRecord, StorePort } from '../src/ports.ts'

type FakeUser = { id: string; email: string; password: string; mfa: boolean }

export class FakeAuth implements AuthPort {
  users = new Map<string, FakeUser>()
  signedOut: AuthTokens[] = []
  add(email: string, password: string, mfa = false): FakeUser {
    const u = { id: crypto.randomUUID(), email, password, mfa }
    this.users.set(email, u)
    return u
  }
  private byToken(t: AuthTokens) {
    return [...this.users.values()].find((u) => t.accessToken === `sa-${u.id}`)
  }
  async signInWithPassword(email: string, password: string) {
    const u = this.users.get(email)
    if (!u || u.password !== password) return { ok: false as const }
    return { ok: true as const, userId: u.id, email: u.email, hasVerifiedMfa: u.mfa, tokens: { accessToken: `sa-${u.id}`, refreshToken: `sr-${u.id}` } }
  }
  async verifyMfa(t: AuthTokens, code: string) {
    return Boolean(this.byToken(t)?.mfa) && code === '123456'
  }
  async startEnroll(t: AuthTokens) {
    return this.byToken(t) ? { factorId: crypto.randomUUID(), qr: 'data:image/svg+xml;base64,AAA', secret: 'SEGREDO' } : null
  }
  async confirmEnroll(t: AuthTokens, _factorId: string, code: string) {
    const u = this.byToken(t)
    if (!u || code !== '654321') return false
    u.mfa = true
    return true
  }
  async getUser(userId: string) {
    const u = [...this.users.values()].find((x) => x.id === userId)
    return u ? { email: u.email, hasVerifiedMfa: u.mfa } : null
  }
  async signOut(t: AuthTokens) {
    this.signedOut.push(t)
  }
}

type Dev = DeviceRecord & { userId: string; publicKey: string }
type Sess = NewSession & { id: string; revoked: boolean }

export class FakeStore implements StorePort {
  devices: Dev[] = []
  sessions: Sess[] = []
  pending: PendingRecord[] = []
  nonces = new Set<string>()
  attempts: Array<{ emailHash: string; ip: string; success: boolean; at: number }> = []
  entitlements = new Map<string, EntitlementRow[]>()

  async upsertDevice(userId: string, publicKey: string, name: string, tpm: boolean) {
    let d = this.devices.find((x) => x.userId === userId && x.publicKey === publicKey)
    if (!d) {
      d = { id: crypto.randomUUID(), userId, publicKey, name, tpm, createdAt: new Date().toISOString(), lastSeenAt: null, revoked: false }
      this.devices.push(d)
    }
    return { id: d.id, revoked: d.revoked }
  }
  async touchDevice(id: string, at: Date) {
    const d = this.devices.find((x) => x.id === id)
    if (d) d.lastSeenAt = at.toISOString()
  }
  async createSession(s: NewSession) {
    const id = crypto.randomUUID()
    this.sessions.push({ ...s, id, revoked: false })
    return id
  }
  private view(s: Sess | undefined): SessionRecord | null {
    if (!s) return null
    const d = this.devices.find((x) => x.id === s.deviceId)!
    return {
      id: s.id, userId: s.userId, deviceId: s.deviceId, devicePublicKey: d.publicKey, deviceRevoked: d.revoked,
      sessionPublicKey: s.sessionPublicKey, aal: s.aal, accessExpiresAt: s.accessExpiresAt, refreshExpiresAt: s.refreshExpiresAt,
      revoked: s.revoked,
    }
  }
  async findSessionByAccessHash(h: string) {
    return this.view(this.sessions.find((s) => s.accessHash === h))
  }
  async findSessionByRefreshHash(h: string) {
    return this.view(this.sessions.find((s) => s.refreshHash === h))
  }
  async rotateSession(id: string, next: Parameters<StorePort['rotateSession']>[1]) {
    Object.assign(this.sessions.find((s) => s.id === id)!, next)
  }
  async setSessionAal(id: string, aal: 'aal2') {
    this.sessions.find((s) => s.id === id)!.aal = aal
  }
  async revokeSession(id: string) {
    this.sessions.find((s) => s.id === id)!.revoked = true
  }
  async revokeOtherSessions(userId: string, except: string) {
    for (const s of this.sessions) if (s.userId === userId && s.id !== except) s.revoked = true
  }
  async useNonce(scope: string, nonce: string) {
    const k = `${scope}|${nonce}`
    if (this.nonces.has(k)) return false
    this.nonces.add(k)
    return true
  }
  async createPending(p: Omit<PendingRecord, 'id' | 'attempts'>) {
    const id = crypto.randomUUID()
    this.pending.push({ ...p, id, attempts: 0 })
    return id
  }
  async getPending(id: string) {
    return this.pending.find((p) => p.id === id) ?? null
  }
  async bumpPendingAttempts(id: string) {
    const p = this.pending.find((x) => x.id === id)!
    p.attempts += 1
    return p.attempts
  }
  async deletePending(id: string) {
    this.pending = this.pending.filter((p) => p.id !== id)
  }
  async recordLoginAttempt(emailHash: string, ip: string, success: boolean) {
    this.attempts.push({ emailHash, ip, success, at: Date.now() })
  }
  async countLoginFailures(emailHash: string, ip: string, since: Date) {
    const f = this.attempts.filter((a) => !a.success && a.at >= since.getTime())
    return { byEmail: f.filter((a) => a.emailHash === emailHash).length, byIp: f.filter((a) => a.ip === ip).length }
  }
  async listEntitlements(userId: string) {
    return this.entitlements.get(userId) ?? []
  }
  async listDevices(userId: string) {
    return this.devices.filter((d) => d.userId === userId).map(({ userId: _u, publicKey: _p, ...d }) => d)
  }
  async renameDevice(userId: string, id: string, name: string) {
    const d = this.devices.find((x) => x.id === id && x.userId === userId && !x.revoked)
    if (!d) return false
    d.name = name
    return true
  }
  async revokeDevice(userId: string, id: string) {
    const d = this.devices.find((x) => x.id === id && x.userId === userId && !x.revoked)
    if (!d) return false
    d.revoked = true
    for (const s of this.sessions) if (s.deviceId === id) s.revoked = true // espelha o trigger do banco
    return true
  }
}
