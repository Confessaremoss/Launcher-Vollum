import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decideAccess } from '../../src/lib/auth/access.ts'

const U = '11111111-1111-4111-8111-111111111111'
const E = 'a@test.dev'

test('sem claims é anônimo', () => {
  assert.deepEqual(decideAccess({ claims: null, nextLevel: null }), { kind: 'anon' })
})
test('MFA ativo com sessão aal1 exige desafio', () => {
  assert.deepEqual(decideAccess({ claims: { sub: U, email: E, aal: 'aal1' }, nextLevel: 'aal2' }), { kind: 'needs_mfa' })
})
test('aal ausente conta como aal1', () => {
  assert.deepEqual(decideAccess({ claims: { sub: U, email: E }, nextLevel: 'aal2' }), { kind: 'needs_mfa' })
})
test('aal desconhecido conta como aal1', () => {
  assert.deepEqual(decideAccess({ claims: { sub: U, email: E, aal: 'aal3' }, nextLevel: 'aal2' }), { kind: 'needs_mfa' })
})
test('sem MFA, aal1 basta', () => {
  assert.deepEqual(decideAccess({ claims: { sub: U, email: E, aal: 'aal1' }, nextLevel: 'aal1' }), {
    kind: 'ok', viewer: { id: U, email: E, aal: 'aal1', mfaEnrolled: false },
  })
})
test('com MFA e aal2, ok', () => {
  assert.deepEqual(decideAccess({ claims: { sub: U, email: E, aal: 'aal2' }, nextLevel: 'aal2' }), {
    kind: 'ok', viewer: { id: U, email: E, aal: 'aal2', mfaEnrolled: true },
  })
})
test('nível desconhecido (erro ao consultar) falha fechado', () => {
  assert.deepEqual(decideAccess({ claims: { sub: U, email: E, aal: 'aal1' }, nextLevel: null }), { kind: 'needs_mfa' })
})
test('sub vazio é anônimo', () => {
  assert.deepEqual(decideAccess({ claims: { sub: '', email: E, aal: 'aal2' }, nextLevel: 'aal2' }), { kind: 'anon' })
})
