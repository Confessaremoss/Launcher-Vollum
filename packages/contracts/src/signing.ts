/**
 * Assinatura de requisições entre o VELLUM Launcher e a API (P-256 / ECDSA-SHA256, assinatura r||s de 64 bytes,
 * chave pública "raw" não comprimida de 65 bytes, tudo em base64url). O núcleo Rust do Launcher implementa
 * exatamente o mesmo formato (mesmo vetor de teste).
 */
export const SIGNING = {
  timestamp: 'x-vellum-timestamp',
  nonce: 'x-vellum-nonce',
  deviceSignature: 'x-vellum-device-signature',
  sessionSignature: 'x-vellum-session-signature',
  windowSeconds: 60,
} as const

export type CanonicalInput = { method: string; path: string; timestamp: number; nonce: string; bodySha256: string }

export function canonicalRequest({ method, path, timestamp, nonce, bodySha256 }: CanonicalInput): string {
  for (const part of [method, path, nonce, bodySha256]) {
    if (/[\r\n]/.test(part)) throw new Error('campo com quebra de linha')
  }
  if (!Number.isSafeInteger(timestamp)) throw new Error('timestamp inválido')
  return ['VELLUM-V1', method.toUpperCase(), path, String(timestamp), nonce, bodySha256].join('\n')
}

export async function sha256Hex(data: Uint8Array<ArrayBuffer> | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function fromBase64Url(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)
  try {
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  } catch {
    return null
  }
}

export function toBase64Url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** true só se a assinatura confere. Entrada malformada é false, nunca exceção. */
export async function verifyP256(publicKeyB64u: string, signatureB64u: string, message: string): Promise<boolean> {
  const raw = fromBase64Url(publicKeyB64u)
  const sig = fromBase64Url(signatureB64u)
  if (!raw || raw.length !== 65 || raw[0] !== 4 || !sig || sig.length !== 64) return false
  try {
    const key = await crypto.subtle.importKey('raw', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, new TextEncoder().encode(message))
  } catch {
    return false
  }
}
