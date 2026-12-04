import type { EntitlementRow } from '@vellum/contracts'
import type { AuthPort, ConnectLimits, ConnectRecord, ConsumeResult, DeviceRecord, NewConnect, NewSession, NewSessionTokens, SessionRecord, SiteUser, StorePort, ActivateResult, KeyLoginInput, KeyLoginStatus, LicenseRecord, RedeemResult } from '../src/ports.ts'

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
  byEmail(email: string) {
    return [...this.users.values()].find((u) => u.email.toLowerCase() === email.toLowerCase())
  }
  async createUserByEmail(email: string) {
    if (this.byEmail(email)) return 'exists' as const
    this.add(email)
    return 'ok' as const
  }
}

type Dev = DeviceRecord & { userId: string; publicKey: string }
type Sess = NewSession & { id: string; revoked: boolean }
type Conn = ConnectRecord & { deviceCodeHash: string; approvalHash: string | null }

export class FakeStore implements StorePort {
  devices: Dev[] = []
  sessions: Sess[] = []
  connects: Conn[] = []
  nonces = new Set<string>()
  siteAttempts: Array<{ userId: string; ok: boolean; at: number }> = []
  entitlements = new Map<string, EntitlementRow[]>()
  banned = new Set<string>()
  deviceBans = new Set<string>()
  licenses: Array<LicenseRecord & { userId: string | null; keyHash: string | null }> = []
  now = () => Date.now()

  private upsertDevice(userId: string, publicKey: string, name: string, tpm: boolean) {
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
  private createSession(s: NewSession) {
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
  async useNonce(scope: string, nonce: string) {
    const k = `${scope}|${nonce}`
    if (this.nonces.has(k)) return false
    this.nonces.add(k)
    return true
  }
  async createConnect(c: NewConnect, limits: ConnectLimits) {
    const since = limits.since.getTime()
    if (c.requesterIp && this.connects.filter((x) => x.requesterIp === c.requesterIp && x.createdAt >= since).length >= limits.maxPerIp) return 'limit' as const
    if (this.connects.filter((x) => x.devicePublicKey === c.devicePublicKey && x.createdAt >= since).length >= limits.maxPerKey) return 'limit' as const
    if (this.connects.some((x) => x.userCode === c.userCode)) return 'collision' as const
    this.connects.push({ ...c, id: crypto.randomUUID(), status: 'pending', userId: null, approvedAal: null, approvalHash: null, createdAt: this.now(), decidedAt: null })
    return 'ok' as const
  }
  async findConnectByDeviceCodeHash(h: string) {
    return this.connects.find((c) => c.deviceCodeHash === h) ?? null
  }
  async findConnectByUserCode(code: string) {
    return this.connects.find((c) => c.userCode === code) ?? null
  }
  async decideConnect(id: string, d: { userId: string; approve: boolean; aal: 'aal1' | 'aal2'; approvalHash: string | null }) {
    const c = this.connects.find((x) => x.id === id && x.status === 'pending' && x.expiresAt > this.now())
    if (!c) return false
    c.status = d.approve ? 'approved' : 'denied'
    c.userId = d.userId
    c.approvedAal = d.aal
    c.approvalHash = d.approvalHash
    c.decidedAt = this.now()
    return true
  }
  // Espelha public.launcher_consume_connect (testado em 11_launcher_connect_rpc.test.sql).
  async consumeConnect(id: string, approvalHash: string, t: NewSessionTokens, decidedAfter: Date): Promise<ConsumeResult> {
    const c = this.connects.find((x) => x.id === id)
    if (!c || c.status !== 'approved' || c.approvalHash !== approvalHash) return { status: 'invalid' }
    if ((c.decidedAt ?? 0) < decidedAfter.getTime()) return { status: 'expired' }
    c.status = 'consumed'
    const dev = this.upsertDevice(c.userId!, c.devicePublicKey, c.deviceName, c.tpm)
    if (dev.revoked) return { status: 'revoked' }
    for (const s of this.sessions) if (s.deviceId === dev.id) s.revoked = true
    this.createSession({ userId: c.userId!, deviceId: dev.id, aal: c.approvedAal!, ...t })
    return { status: 'ok', userId: c.userId!, deviceId: dev.id, aal: c.approvedAal! }
  }
  async recordSiteAttempt(userId: string, ok: boolean) {
    this.siteAttempts.push({ userId, ok, at: this.now() })
  }
  async countSiteFailures(userId: string, since: Date) {
    return this.siteAttempts.filter((a) => a.userId === userId && !a.ok && a.at >= since.getTime()).length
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
  async isDeviceBanned(pk: string) {
    return this.deviceBans.has(pk)
  }
  async isBanned(userId: string) {
    return this.banned.has(userId)
  }
  async listLicenses(userId: string) {
    return this.licenses.filter((l) => l.userId === userId).map(({ userId: _u, keyHash: _k, ...l }) => l)
  }
  async activateLicense(userId: string, deviceId: string, id: string): Promise<ActivateResult> {
    if (this.banned.has(userId)) return 'banned'
    const l = this.licenses.find((x) => x.id === id && x.userId === userId && x.status === 'available')
    if (!l) return 'not_found'
    if (l.deviceId) return l.deviceId === deviceId ? 'ok' : 'other_device'
    if (l.expiresAt && Date.parse(l.expiresAt) <= this.now()) return 'expired'
    l.deviceId = deviceId
    if (!l.activatedAt) {
      l.activatedAt = new Date(this.now()).toISOString()
      if (l.durationDays) l.expiresAt = new Date(this.now() + l.durationDays * 86400_000).toISOString()
    }
    return 'ok'
  }
  wallets = new Map<string, number>()
  ledger: Array<{ userId: string; action: string; cost: number }> = []
  async spendTokens(userId: string, action: string, cost: number, allowance: number) {
    const b = this.wallets.get(userId) ?? allowance
    if (b < cost) { this.wallets.set(userId, b); return -1 }
    this.wallets.set(userId, b - cost)
    if (cost > 0) this.ledger.push({ userId, action, cost })
    return b - cost
  }
  ledgerKeys = new Map<string, string>()
  unlimitedWallets = new Set<string>()
  async spendTokensOnce(userId: string, action: string, cost: number, allowance: number, _days: number, key: string | null) {
    if (this.unlimitedWallets.has(userId)) return { status: 'ok' as const, balance: this.wallets.get(userId) ?? allowance, unlimited: true }
    if (key) {
      const prev = this.ledgerKeys.get(`${userId}|${key}`)
      if (prev) return prev === action ? { status: 'replay' as const, balance: this.wallets.get(userId) } : { status: 'conflict' as const }
    }
    const b = await this.spendTokens(userId, action, cost, allowance)
    if (b < 0) return { status: 'insufficient' as const, balance: this.wallets.get(userId) }
    if (key && cost > 0) this.ledgerKeys.set(`${userId}|${key}`, action)
    return { status: 'ok' as const, balance: b }
  }
  async listTokenLedger(userId: string, limit: number) {
    return this.ledger.filter((l) => l.userId === userId).slice(-limit).reverse().map((l) => ({ action: l.action, cost: l.cost, balanceAfter: 0, createdAt: new Date(this.now()).toISOString() }))
  }
  /** Para o keyLogin achar a conta pelo e-mail (no banco real é auth.users). */
  auth: FakeAuth | null = null
  async keyLogin(i: KeyLoginInput): Promise<KeyLoginStatus> {
    if (this.deviceBans.has(i.devicePublicKey)) return 'device_banned'
    const l = this.licenses.find((x) => x.keyHash === i.keyHash)
    const u = this.auth?.byEmail(i.email)
    if (i.mode === 'register' && l?.userId) return 'already_linked'
    if (i.mode === 'login' && (!l || !u || l.userId !== u.id)) return 'not_linked'
    if (!l || l.status !== 'available') return 'invalid'
    if (l.userId) { if (!u || u.id !== l.userId) return 'invalid' }
    else {
      if (!u) return 'new_account'
      if (this.licenses.some((x) => x.userId === u.id)) return 'account_has_keys'
      l.userId = u.id
    }
    if (this.banned.has(u.id)) return 'banned'
    const dev = this.upsertDevice(u.id, i.devicePublicKey, i.deviceName, i.tpm)
    const r = await this.activateLicense(u.id, dev.id, l.id)
    if (r !== 'ok') return r === 'not_found' ? 'invalid' : r
    for (const s of this.sessions) if (s.deviceId === dev.id) s.revoked = true
    this.createSession({ userId: u.id, deviceId: dev.id, aal: 'key', ...i.tokens })
    return 'ok'
  }
  async redeemKey(userId: string, keyHash: string): Promise<RedeemResult> {
    const l = this.licenses.find((x) => x.keyHash === keyHash && x.userId === null && x.status === 'available')
    if (!l) return 'invalid'
    l.userId = userId
    return 'ok'
  }
}
