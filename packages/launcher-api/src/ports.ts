import type { EntitlementRow } from '@vellum/contracts'

/** Usuário do site validado a partir do JWT do Supabase (rotas chamadas pelo site, nunca pelo Launcher). */
export type SiteUser = { userId: string; email: string; aal: 'aal1' | 'aal2'; hasVerifiedMfa: boolean }

export interface AuthPort {
  /** Valida o JWT no Supabase Auth (getUser) e devolve o usuário, o nível da sessão e se ele tem MFA ativo. */
  verifyUserJwt(jwt: string): Promise<SiteUser | null>
  getUser(userId: string): Promise<{ email: string; hasVerifiedMfa: boolean } | null>
  /** Cria a conta só com o e-mail (sem senha), para a primeira entrada por E-mail + Key. */
  createUserByEmail(email: string): Promise<'ok' | 'exists' | 'error'>
}

export type SessionRecord = {
  id: string
  userId: string
  deviceId: string
  devicePublicKey: string
  deviceRevoked: boolean
  sessionPublicKey: string
  /** aal1/aal2: entrou pelo site (sem/com 2FA); key: entrou com E-mail + Key no Launcher. */
  aal: 'aal1' | 'aal2' | 'key'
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
  loopbackPort: number | null
  createdAt: number
  expiresAt: number
  decidedAt: number | null
}

export type NewConnect = Pick<ConnectRecord, 'userCode' | 'devicePublicKey' | 'deviceName' | 'tpm' | 'requesterIp' | 'expiresAt'> & {
  deviceCodeHash: string
  loopbackPort: number
}

export type ConnectLimits = { maxPerIp: number; maxPerKey: number; since: Date }

export type NewSessionTokens = {
  sessionPublicKey: string
  accessHash: string
  refreshHash: string
  accessExpiresAt: number
  refreshExpiresAt: number
}

export type ConsumeResult =
  | { status: 'ok'; userId: string; deviceId: string; aal: 'aal1' | 'aal2' }
  | { status: 'invalid' | 'expired' | 'revoked' }

export type DeviceRecord = {
  id: string
  name: string
  tpm: boolean
  createdAt: string
  lastSeenAt: string | null
  revoked: boolean
}

export type LicenseRecord = {
  id: string
  productId: string
  status: 'pending' | 'available' | 'rejected' | 'revoked' | 'blocked'
  durationDays: number | null
  deviceId: string | null
  activatedAt: string | null
  expiresAt: string | null
  keyHint: string | null
  /** Tokens da key FREE: regra do plano (padrão), ∞ ou lote somado na ativação. */
  tokensMode?: 'plan' | 'unlimited' | 'amount'
}

export type ActivateResult = 'ok' | 'not_found' | 'other_device' | 'expired' | 'banned' | 'free_used' | 'device_banned' | 'used_on_pc'

export type KeyLoginInput = {
  /** register = 1º acesso (key ainda sem vínculo); login = key já vinculada a este e-mail. Sem modo = Launcher antigo. */
  mode?: 'register' | 'login'
  email: string
  keyHash: string
  devicePublicKey: string
  deviceName: string
  tpm: boolean
  ip: string | null
  tokens: NewSessionTokens
}
export type KeyLoginStatus =
  | 'ok' | 'new_account' | 'invalid' | 'limit' | 'account_has_keys' | 'other_device' | 'expired' | 'key_expired'
  | 'used_up' | 'free_used' | 'used_on_pc' | 'banned' | 'device_banned' | 'already_linked' | 'not_linked'

export type RedeemResult = 'ok' | 'invalid' | 'expired' | 'used_up' | 'already' | 'banned'

export interface StorePort {
  touchDevice(deviceId: string, at: Date): Promise<void>
  findSessionByAccessHash(hash: string): Promise<SessionRecord | null>
  findSessionByRefreshHash(hash: string): Promise<SessionRecord | null>
  rotateSession(
    id: string,
    next: { accessHash: string; refreshHash: string; sessionPublicKey: string; accessExpiresAt: number; refreshExpiresAt: number },
  ): Promise<void>
  revokeSession(id: string): Promise<void>
  /** false se o nonce já foi usado nesse escopo. */
  useNonce(scope: string, nonce: string, expiresAt: Date): Promise<boolean>
  /** Atômico: respeita os limites por IP e por chave. 'collision' = código curto repetido (sortear outro). */
  createConnect(c: NewConnect, limits: ConnectLimits): Promise<'ok' | 'limit' | 'collision'>
  findConnectByDeviceCodeHash(hash: string): Promise<ConnectRecord | null>
  findConnectByUserCode(userCode: string): Promise<ConnectRecord | null>
  /** Só decide pedido ainda pendente; false se outro já decidiu (corrida). */
  decideConnect(id: string, d: { userId: string; approve: boolean; aal: 'aal1' | 'aal2'; approvalHash: string | null }): Promise<boolean>
  /**
   * Atômico: confere a confirmação do loopback, marca consumido, cria/acha o dispositivo,
   * derruba as sessões antigas dele e cria a nova. Aprovação anterior a decidedAfter = 'expired'.
   */
  consumeConnect(id: string, approvalHash: string, session: NewSessionTokens, decidedAfter: Date): Promise<ConsumeResult>
  recordSiteAttempt(userId: string, ok: boolean): Promise<void>
  countSiteFailures(userId: string, since: Date): Promise<number>
  listEntitlements(userId: string): Promise<EntitlementRow[]>
  listDevices(userId: string): Promise<DeviceRecord[]>
  renameDevice(userId: string, deviceId: string, name: string): Promise<boolean>
  revokeDevice(userId: string, deviceId: string): Promise<boolean>
  isBanned(userId: string): Promise<boolean>
  /** HWID (chave pública do dispositivo) banido pelo admin. */
  isDeviceBanned(devicePublicKey: string): Promise<boolean>
  listLicenses(userId: string): Promise<LicenseRecord[]>
  /** Atômico no banco: prende a licença do usuário a este PC (o prazo começa na primeira ativação). */
  activateLicense(userId: string, deviceId: string, licenseId: string): Promise<ActivateResult>
  /** Resgata uma key (hash = sha256 hex da key normalizada). Uso único: ainda sem dono; vários usos: cria uma licença para esta conta. */
  redeemKey(userId: string, keyHash: string): Promise<RedeemResult>
  /** Atômico no banco: confere e-mail + key, resgata se preciso, prende ao PC e cria a sessão. */
  keyLogin(input: KeyLoginInput): Promise<KeyLoginStatus>
  /** Atômico: cria/renova a carteira do ciclo e debita. Saldo novo, ou -1 se faltar token. */
  spendTokens(userId: string, action: string, cost: number, allowance: number, periodDays: number): Promise<number>
  /** Igual, com Idempotency-Key: mesma chave não debita duas vezes; chave com outra ação = conflict. */
  spendTokensOnce(userId: string, action: string, cost: number, allowance: number, periodDays: number, key: string | null): Promise<{ status: 'ok' | 'replay' | 'insufficient' | 'conflict'; balance?: number; unlimited?: boolean }>
  /** Extrato (mais recente primeiro). */
  listTokenLedger(userId: string, limit: number): Promise<Array<{ action: string; cost: number; balanceAfter: number; createdAt: string }>>
}

export type Clock = () => Date
