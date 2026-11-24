import { test } from 'node:test'
import assert from 'node:assert/strict'
import { safeRedirect } from '../src/redirect.ts'

test('aceita caminho interno', () => {
  assert.equal(safeRedirect('/painel/dispositivos'), '/painel/dispositivos')
  assert.equal(safeRedirect('/painel?aba=plano#topo'), '/painel?aba=plano#topo')
})
test('recusa destinos externos e esquisitos', () => {
  for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', '/%2F%2Fevil.com', '/%5Cevil.com',
    'javascript:alert(1)', 'painel', '', '   ', '/\tevil', '/%E0%A4%A']) {
    assert.equal(safeRedirect(bad), '/painel', `deveria recusar: ${JSON.stringify(bad)}`)
  }
})
test('null e undefined caem no fallback', () => {
  assert.equal(safeRedirect(null), '/painel')
  assert.equal(safeRedirect(undefined, '/login'), '/login')
})
