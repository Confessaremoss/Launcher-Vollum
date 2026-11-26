import { invoke } from '@tauri-apps/api/core'

export type Plan = 'free' | 'pro' | 'studio' | 'enterprise'
export type Me = { email: string; plan: Plan; addons: string[]; mfaEnabled: boolean; device: { id: string; name: string } }
export type Device = { id: string; name: string; tpm: boolean; createdAt: string; lastSeenAt: string | null; revoked: boolean; current: boolean }
export type License = {
  id: string
  plan: Plan
  status: 'pending' | 'available'
  durationDays: number | null
  expiresAt: string | null
  keyHint: string | null
  expired: boolean
  where: 'none' | 'this' | 'other'
}
export type ConnectStart = { userCode: string; expiresIn: number; interval: number; opened: boolean; verificationUri: string }
export type BuildInfo = { siteUrl: string; testMode: boolean }
export type SitePage = '/painel' | '/painel/seguranca' | '/painel/dispositivos' | '/painel/licencas' | '/precos' | '/cadastro' | '/download'

/** Única ponte com o núcleo Rust. A interface nunca vê token, chave nem senha (a senha nem passa pelo Launcher). */
export const api = {
  sessionRestore: () => invoke<boolean>('session_restore'),
  buildInfo: () => invoke<BuildInfo>('build_info'),
  connectStart: () => invoke<ConnectStart>('connect_start'),
  connectPoll: () => invoke<string>('connect_poll'),
  connectReopen: () => invoke<void>('connect_reopen'),
  connectCancel: () => invoke<void>('connect_cancel'),
  openSite: (page: SitePage) => invoke<void>('open_site', { page }),
  me: () => invoke<Me>('me'),
  devices: async () => (await invoke<{ devices: Device[] }>('devices')).devices,
  renameDevice: (deviceId: string, name: string) => invoke<void>('rename_device', { deviceId, name }),
  revokeDevice: (deviceId: string) => invoke<void>('revoke_device', { deviceId }),
  licenses: async () => (await invoke<{ licenses: License[] }>('licenses')).licenses,
  activateLicense: (licenseId: string) => invoke<void>('activate_license', { licenseId }),
  redeemKey: (key: string) => invoke<void>('redeem_key', { key }),
  /** Salva o ZIP exportado em Downloads\\VELLUM e devolve o caminho. */
  saveExport: (fileName: string, bytes: Uint8Array) => invoke<string>('save_export', bytes, { headers: { 'x-file-name': fileName } }),
  explorerListDir: (path: string) => invoke<{ path: string; entries: Array<{ name: string; is_dir: boolean; size: number }> }>('explorer_list_dir', { path }),
  explorerReadText: (path: string) => invoke<{ path: string; text: string }>('explorer_read_text', { path }),
  explorerInspect: (path: string) => invoke<Record<string, unknown>>('explorer_inspect', { path }),
  logout: () => invoke<void>('logout'),
}
