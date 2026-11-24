import { invoke } from '@tauri-apps/api/core'

export type Plan = 'free' | 'pro' | 'studio' | 'enterprise'
export type Me = { email: string; plan: Plan; addons: string[]; mfaEnabled: boolean; device: { id: string; name: string } }
export type Device = { id: string; name: string; tpm: boolean; createdAt: string; lastSeenAt: string | null; revoked: boolean; current: boolean }

/** Única ponte com o núcleo Rust. A interface nunca vê token, senha guardada nem chave. */
export const api = {
  sessionRestore: () => invoke<boolean>('session_restore'),
  login: (email: string, password: string) => invoke<'ok' | 'mfa_required'>('login', { email, password }),
  verifyMfa: (code: string) => invoke<void>('verify_mfa', { code }),
  me: () => invoke<Me>('me'),
  devices: async () => (await invoke<{ devices: Device[] }>('devices')).devices,
  renameDevice: (deviceId: string, name: string) => invoke<void>('rename_device', { deviceId, name }),
  revokeDevice: (deviceId: string) => invoke<void>('revoke_device', { deviceId }),
  mfaEnrollStart: (password: string) => invoke<{ qr: string; secret: string }>('mfa_enroll_start', { password }),
  mfaEnrollConfirm: (code: string) => invoke<void>('mfa_enroll_confirm', { code }),
  logout: () => invoke<void>('logout'),
}
