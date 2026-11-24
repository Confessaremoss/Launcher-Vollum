import { fromBase64Url, sha256Hex, toBase64Url } from '@vellum/contracts'

export function randomToken(prefix: string, bytes = 32): string {
  const b = new Uint8Array(bytes)
  crypto.getRandomValues(b)
  return `${prefix}${toBase64Url(b)}`
}

export function hashToken(token: string): Promise<string> {
  return sha256Hex(token)
}

export async function importPendingKey(base64Key: string): Promise<CryptoKey> {
  const raw = fromBase64Url(base64Key.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''))
  if (!raw || raw.length !== 32) throw new Error('LAUNCHER_PENDING_KEY precisa ter 32 bytes em base64')
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

/** AES-256-GCM: base64url(iv || ciphertext). */
export async function sealJson(key: CryptoKey, value: unknown): Promise<string> {
  const iv = new Uint8Array(12)
  crypto.getRandomValues(iv)
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value))))
  const out = new Uint8Array(iv.length + ct.length)
  out.set(iv)
  out.set(ct, iv.length)
  return toBase64Url(out)
}

export async function openJson<T>(key: CryptoKey, sealed: string): Promise<T | null> {
  const bytes = fromBase64Url(sealed)
  if (!bytes || bytes.length < 13) return null
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12))
    return JSON.parse(new TextDecoder().decode(pt)) as T
  } catch {
    return null
  }
}
