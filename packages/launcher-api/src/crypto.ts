import { sha256Hex, toBase64Url } from '@vellum/contracts'

export function randomToken(prefix: string, bytes = 32): string {
  const b = new Uint8Array(bytes)
  crypto.getRandomValues(b)
  return `${prefix}${toBase64Url(b)}`
}

export function hashToken(token: string): Promise<string> {
  return sha256Hex(token)
}
