/** Content-Security-Policy com nonce por requisição. Montado no proxy.ts. */
/** https: o site é servido por https (só então pede upgrade das requisições). */
export type CspOptions = { dev: boolean; https: boolean; supabaseUrl: string }

const TURNSTILE = 'https://challenges.cloudflare.com'

export function newNonce(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return btoa(String.fromCharCode(...bytes))
}

export function buildCsp(nonce: string, { dev, https, supabaseUrl }: CspOptions): string {
  const script = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", TURNSTILE]
  if (dev) script.push("'unsafe-eval'")
  const directives: Array<[string, string[]]> = [
    ['default-src', ["'self'"]],
    ['script-src', script],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'data:', 'blob:']],
    ['font-src', ["'self'"]],
    ['connect-src', ["'self'", new URL(supabaseUrl).origin, TURNSTILE]],
    ['frame-src', [TURNSTILE]],
    ['frame-ancestors', ["'none'"]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'none'"]],
    ['form-action', ["'self'"]],
  ]
  const parts = directives.map(([name, values]) => `${name} ${values.join(' ')}`)
  if (https) parts.push('upgrade-insecure-requests')
  return parts.join('; ')
}
