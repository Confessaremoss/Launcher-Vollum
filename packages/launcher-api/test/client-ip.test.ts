import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clientIp } from '../src/client-ip.ts'

const h = (xff?: string) => new Headers(xff === undefined ? {} : { 'x-forwarded-for': xff })

test('pega o IP de trás para frente no x-forwarded-for, pulando os proxies confiáveis', () => {
  // O cliente pode inventar o começo da lista; só o fim é escrito pelos proxies.
  assert.equal(clientIp(h('6.6.6.6, 177.10.20.30'), 0), '177.10.20.30')
  assert.equal(clientIp(h('6.6.6.6, 177.10.20.30, 104.16.0.1'), 1), '177.10.20.30')
  assert.equal(clientIp(h('177.10.20.30'), 0), '177.10.20.30')
})

test('sem header, lista curta ou valor que não é IP: desconhecido (string vazia)', () => {
  assert.equal(clientIp(h(), 0), '')
  assert.equal(clientIp(h('177.10.20.30'), 1), '')
  assert.equal(clientIp(h('não-é-ip'), 0), '')
  assert.equal(clientIp(h('<script>'), 0), '')
})

test('aceita IPv6', () => {
  assert.equal(clientIp(h('2804:14c:1:2::5'), 0), '2804:14c:1:2::5')
})
