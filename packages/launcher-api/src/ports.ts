import type { EntitlementRow } from '@vellum/contracts'

/** Usuário do site validado a partir do JWT do Supabase (rotas chamadas pelo site, nunca pelo Launcher). */
export type SiteUser = { userId: string; email: string; aal: 'aal1' | 'aal2'; hasVerifiedMfa: boolean }

export interface AuthPort {
  /** Valida o JWT no Supabase Auth (getUser) e devolve o usuário, o nível da sessão e se ele tem MFA ativo. */
  verifyUserJwt(jwt: string): Promise<SiteUser | null>
  getUser(userId: string): Promise<{ email: string; hasVerifiedMfa: boolean } | null>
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

export type ConnectStatus = 'pending' | 'approved' | 'denied' | 'consumed'

export type ConnectRecord = {
  id: string
  userCode: string
  devicePublicKey: string
  deviceName: string
  tpm: boolean
  requesterIp: string | null
  status: ConnectStatus
  userId: string | null
  approvedAal: 'aal1' | 'aal2' | null
  createdAt: number
  expiresAt: number
}

export type NewConnect = Pick<ConnectRecord, 'userCode' | 'devicePublicKey' | 'deviceName' | 'tpm' | 'requesterIp' | 'expiresAt'> & {
  deviceCodeHash: string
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
  revokeSession(id: string): Promise<void>
  /** Uma sessão ativa por dispositivo: derruba as anteriores antes de abrir a nova. */
  revokeSessionsOfDevice(deviceId: string): Promise<void>
  /** false se o nonce já foi usado nesse escopo. */
  useNonce(scope: string, nonce: string, expiresAt: Date): Promise<boolean>
  /** false se o código curto colidiu com outro (o chamador sorteia outro). */
  createConnect(c: NewConnect): Promise<boolean>
  countConnectsFromIp(ip: string, since: Date): Promise<number>
  findConnectByDeviceCodeHash(hash: string): Promise<ConnectRecord | null>
  findConnectByUserCode(userCode: string): Promise<ConnectRecord | null>
  /** Só decide pedido ainda pendente; false se outro já decidiu (corrida). */
  decideConnect(id: string, d: { userId: string; approve: boolean; aal: 'aal1' | 'aal2' }): Promise<boolean>
  /** approved → consumed, uma vez só; false se já foi consumido. */
  consumeConnect(id: string): Promise<boolean>
  listEntitlements(userId: string): Promise<EntitlementRow[]>
  listDevices(userId: string): Promise<DeviceRecord[]>
  renameDevice(userId: string, deviceId: string, name: string): Promise<boolean>
  revokeDevice(userId: string, deviceId: string): Promise<boolean>
}

export type Clock = () => Date
