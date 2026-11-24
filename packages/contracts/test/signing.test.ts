import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canonicalRequest, sha256Hex, verifyP256, SIGNING } from '../src/signing.ts'

// Vetor fixo, repetido no teste Rust do Launcher (apps/launcher/src-tauri/src/signing.rs) para garantir paridade.
const VECTOR = {
  pub: 'BDafwa1pVJ1b0zR34mYc5Ny_FeQP0cjJo70x4OVBgEMb5yLhuYJyAzg9kImBkJgevORFWhRnkTTu1si-fy2ShK0',
  sig: 'XEht94FLLqX7XI303P8J9oZPn7AJVYlE9N-aDsoqHhKLWVBsR_gt1We7y7dKC0Mf_HbTarrnBPGrtMggUU24aA',
  msg: 'VELLUM-V1\nPOST\n/v1/auth/login\n1764000000\nbm9uY2UtMDAwMQ\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
}

test('string canônica tem formato fixo', async () => {
  const body = await sha256Hex(new Uint8Array())
  assert.equal(body, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  assert.equal(
    canonicalRequest({ method: 'post', path: '/v1/auth/login', timestamp: 1764000000, nonce: 'bm9uY2UtMDAwMQ', bodySha256: body }),
    VECTOR.msg,
  )
})

test('verifica o vetor fixo e recusa adulteração', async () => {
  assert.equal(await verifyP256(VECTOR.pub, VECTOR.sig, VECTOR.msg), true)
  assert.equal(await verifyP256(VECTOR.pub, VECTOR.sig, VECTOR.msg.replace('POST', 'GET')), false)
  const bad = VECTOR.sig.slice(0, -2) + (VECTOR.sig.endsWith('aA') ? 'bA' : 'aA')
  assert.equal(await verifyP256(VECTOR.pub, bad, VECTOR.msg), false)
})

test('chave ou assinatura malformada é falso, não exceção', async () => {
  assert.equal(await verifyP256('lixo', VECTOR.sig, VECTOR.msg), false)
  assert.equal(await verifyP256(VECTOR.pub, 'lixo', VECTOR.msg), false)
  assert.equal(await verifyP256(VECTOR.pub, '', VECTOR.msg), false)
})

test('caminho com quebra de linha não entra na string canônica', () => {
  assert.throws(() => canonicalRequest({ method: 'GET', path: '/v1/me\nX', timestamp: 1, nonce: 'n', bodySha256: 'h' }))
  assert.throws(() => canonicalRequest({ method: 'GET', path: '/v1/me', timestamp: 1, nonce: 'a\nb', bodySha256: 'h' }))
})

test('nomes dos headers', () => {
  assert.deepEqual(SIGNING, {
    timestamp: 'x-vellum-timestamp',
    nonce: 'x-vellum-nonce',
    deviceSignature: 'x-vellum-device-signature',
    sessionSignature: 'x-vellum-session-signature',
    windowSeconds: 60,
  })
})
