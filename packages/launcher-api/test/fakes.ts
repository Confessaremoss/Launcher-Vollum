import type { EntitlementRow } from '@vellum/contracts'
import type { AuthPort, ConnectRecord, DeviceRecord, NewConnect, NewSession, SessionRecord, SiteUser, StorePort } from '../src/ports.ts'

type FakeUser = { id: string; email: string; mfa: boolean }

/** JWT falso do site: `jwt.<userId>.<aal>`. */
export function fakeJwt(userId: string, aal: 'aal1' | 'aal2' = 'aal1'): string {
  return `jwt.${userId}.${aal}`
}

export class FakeAuth implements AuthPort {
  users = new Map<string, FakeUser>()
  add(email: string, mfa = false): FakeUser {
    const u = { id: crypto.randomUUID(), email, mfa }
    this.users.set(u.id, u)
    return u
  }
  async verifyUserJwt(jwt: string): Promise<SiteUser | null> {
    const [tag, id, aal] = jwt.split('.')
    const u = id ? this.users.get(id) : undefined
    if (tag !== 'jwt' || !u || (aal !== 'aal1' && aal !== 'aal2')) return null
    return { userId: u.id, email: u.email, aal, hasVerifiedMfa: u.mfa }
  }
  async getUser(userId: string) {
    const u = this.users.get(userId)
    return u ? { email: u.email, hasVerifiedMfa: u.mfa } : null
  }
}

type Dev = DeviceRecord & { userId: string; publicKey: string }
type Sess = NewSession & { id: string; revoked: boolean }
type Conn = ConnectRecord & { deviceCodeHash: string }

export class FakeStore implements StorePort {
  devices: Dev[] = []
  sessions: Sess[] = []
  connects: Conn[] = []
  nonces = new Set<string>()
  entitlements = new Map<string, EntitlementRow[]>()
  now = () => Date.now()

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
  async revokeSession(id: string) {
    this.sessions.find((s) => s.id === id)!.revoked = true
  }
  async revokeSessionsOfDevice(deviceId: string) {
    for (const s of this.sessions) if (s.deviceId === deviceId) s.revoked = true
  }
  async useNonce(scope: string, nonce: string) {
    const k = `${scope}|${nonce}`
    if (this.nonces.has(k)) return false
    this.nonces.add(k)
    return true
  }
  async createConnect(c: NewConnect) {
    if (this.connects.some((x) => x.userCode === c.userCode)) return false
    this.connects.push({ ...c, id: crypto.randomUUID(), status: 'pending', userId: null, approvedAal: null, createdAt: this.now() })
    return true
  }
  async countConnectsFromIp(ip: string, since: Date) {
    return this.connects.filter((c) => c.requesterIp === ip && c.createdAt >= since.getTime()).length
  }
  async findConnectByDeviceCodeHash(h: string) {
    return this.connects.find((c) => c.deviceCodeHash === h) ?? null
  }
  async findConnectByUserCode(code: string) {
    return this.connects.find((c) => c.userCode === code) ?? null
  }
  async decideConnect(id: string, d: { userId: string; approve: boolean; aal: 'aal1' | 'aal2' }) {
    const c = this.connects.find((x) => x.id === id && x.status === 'pending')
    if (!c) return false
    c.status = d.approve ? 'approved' : 'denied'
    c.userId = d.userId
    c.approvedAal = d.aal
    return true
  }
  async consumeConnect(id: string) {
    const c = this.connects.find((x) => x.id === id && x.status === 'approved')
    if (!c) return false
    c.status = 'consumed'
    return true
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
