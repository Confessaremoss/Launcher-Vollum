import type { EntitlementRow } from '@vellum/contracts'

/** Tokens de uma sessão do Supabase Auth. Ficam só no servidor (cifrados quando guardados), nunca vão para o PC. */
export type AuthTokens = { accessToken: string; refreshToken: string }

export type SignInResult =
  | { ok: true; userId: string; email: string; hasVerifiedMfa: boolean; tokens: AuthTokens }
  | { ok: false }

export interface AuthPort {
  signInWithPassword(email: string, password: string): Promise<SignInResult>
  verifyMfa(tokens: AuthTokens, code: string): Promise<boolean>
  startEnroll(tokens: AuthTokens): Promise<{ factorId: string; qr: string; secret: string } | null>
  confirmEnroll(tokens: AuthTokens, factorId: string, code: string): Promise<boolean>
  getUser(userId: string): Promise<{ email: string; hasVerifiedMfa: boolean } | null>
  signOut(tokens: AuthTokens): Promise<void>
}

export type SessionRecord = {
  id: string
  userId: string
  deviceId: string
  devicePublicKey: string
  deviceRevoked: boolean
  sessionPublicKey: string
  aal: 'aal1' | 'aal2'
  accessExpiresAt: number
  refreshExpiresAt: number
  revoked: boolean
}

export type NewSession = Omit<SessionRecord, 'id' | 'devicePublicKey' | 'deviceRevoked' | 'revoked'> & {
  accessHash: string
  refreshHash: string
}

export type PendingRecord = {
  id: string
  kind: 'login_mfa' | 'mfa_enroll'
  userId: string
  devicePublicKey: string
  payloadEnc: string
  attempts: number
  expiresAt: number
}

export type DeviceRecord = {
  id: string
  name: string
  tpm: boolean
  createdAt: string
  lastSeenAt: string | null
  revoked: boolean
}

export interface StorePort {
  /** Devolve o dispositivo dessa chave para o usuário, criando se não existir. */
  upsertDevice(userId: string, publicKey: string, name: string, tpm: boolean): Promise<{ id: string; revoked: boolean }>
  touchDevice(deviceId: string, at: Date): Promise<void>
  createSession(s: NewSession): Promise<string>
  findSessionByAccessHash(hash: string): Promise<SessionRecord | null>
  findSessionByRefreshHash(hash: string): Promise<SessionRecord | null>
  rotateSession(
    id: string,
    next: { accessHash: string; refreshHash: string; sessionPublicKey: string; accessExpiresAt: number; refreshExpiresAt: number },
  ): Promise<void>
  setSessionAal(id: string, aal: 'aal2'): Promise<void>
  revokeSession(id: string): Promise<void>
  revokeOtherSessions(userId: string, exceptSessionId: string): Promise<void>
  /** false se o nonce já foi usado nesse escopo. */
  useNonce(scope: string, nonce: string, expiresAt: Date): Promise<boolean>
  createPending(p: Omit<PendingRecord, 'id' | 'attempts'>): Promise<string>
  getPending(id: string): Promise<PendingRecord | null>
  bumpPendingAttempts(id: string): Promise<number>
  deletePending(id: string): Promise<void>
  recordLoginAttempt(emailHash: string, ip: string, success: boolean): Promise<void>
  countLoginFailures(emailHash: string, ip: string, since: Date): Promise<{ byEmail: number; byIp: number }>
  listEntitlements(userId: string): Promise<EntitlementRow[]>
  listDevices(userId: string): Promise<DeviceRecord[]>
  renameDevice(userId: string, deviceId: string, name: string): Promise<boolean>
  revokeDevice(userId: string, deviceId: string): Promise<boolean>
}

export type Clock = () => Date
