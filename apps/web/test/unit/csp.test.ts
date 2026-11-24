import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCsp, newNonce } from '../../src/lib/security/csp.ts'

function directives(csp: string): Map<string, string> {
  return new Map(csp.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const [name, ...rest] = d.split(/\s+/)
    return [name ?? '', rest.join(' ')]
  }))
}

test('produção: script só com nonce, sem unsafe-inline/eval', () => {
  const d = directives(buildCsp('abc', { dev: false, supabaseUrl: 'https://api.vellum.app' }))
  assert.equal(d.get('script-src'), "'self' 'nonce-abc' 'strict-dynamic' https://challenges.cloudflare.com")
  assert.equal(d.get('frame-ancestors'), "'none'")
  assert.equal(d.get('object-src'), "'none'")
  assert.equal(d.get('base-uri'), "'none'")
  assert.equal(d.get('form-action'), "'self'")
  assert.equal(d.get('frame-src'), 'https://challenges.cloudflare.com')
  assert.equal(d.get('connect-src'), "'self' https://api.vellum.app https://challenges.cloudflare.com")
  assert.ok(d.has('upgrade-insecure-requests'))
})
test('desenvolvimento libera eval (React dev) e não força https', () => {
  const csp = buildCsp('abc', { dev: true, supabaseUrl: 'http://127.0.0.1:54321' })
  assert.match(directives(csp).get('script-src') ?? '', /'unsafe-eval'/)
  assert.ok(!directives(csp).has('upgrade-insecure-requests'))
})
test('nonce é aleatório e base64', () => {
  const a = newNonce(); const b = newNonce()
  assert.notEqual(a, b)
  assert.match(a, /^[A-Za-z0-9+/]{22,}={0,2}$/)
})
