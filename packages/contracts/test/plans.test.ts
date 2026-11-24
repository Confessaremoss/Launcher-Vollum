import { test } from 'node:test'
import assert from 'node:assert/strict'
import { activeAddons, resolvePlan, type EntitlementRow } from '../src/plans.ts'

const now = new Date('2026-12-01T00:00:00Z')
function row(product_id: string, over: Partial<EntitlementRow> = {}): EntitlementRow {
  return { product_id, product_kind: 'plan', starts_at: '2026-11-01T00:00:00Z', expires_at: null, revoked_at: null, ...over }
}

test('sem direitos de acesso o plano é free', () => {
  assert.equal(resolvePlan([], now), 'free')
})
test('um plano ativo é o plano', () => {
  assert.equal(resolvePlan([row('pro')], now), 'pro')
})
test('vence o plano de maior rank', () => {
  assert.equal(resolvePlan([row('pro'), row('studio')], now), 'studio')
  assert.equal(resolvePlan([row('enterprise'), row('pro')], now), 'enterprise')
})
test('vence exatamente no instante de expires_at', () => {
  assert.equal(resolvePlan([row('studio', { expires_at: '2026-12-01T00:00:00Z' })], now), 'free')
  assert.equal(resolvePlan([row('studio', { expires_at: '2026-12-01T00:00:01Z' })], now), 'studio')
})
test('revogado não conta', () => {
  assert.equal(resolvePlan([row('studio', { revoked_at: '2026-11-30T00:00:00Z' })], now), 'free')
})
test('ainda não começou não conta', () => {
  assert.equal(resolvePlan([row('pro', { starts_at: '2026-12-02T00:00:00Z' })], now), 'free')
})
test('add-on não vira plano', () => {
  assert.equal(resolvePlan([row('addon_sprites', { product_kind: 'addon' })], now), 'free')
})
test('id de plano desconhecido é ignorado', () => {
  assert.equal(resolvePlan([row('plano_inexistente')], now), 'free')
})
test('data inválida não concede nada', () => {
  assert.equal(resolvePlan([row('pro', { starts_at: 'lixo' })], now), 'free')
  assert.equal(resolvePlan([row('pro', { expires_at: 'lixo' })], now), 'free')
})
test('activeAddons lista só add-ons ativos, sem duplicar', () => {
  const rows = [
    row('addon_sprites', { product_kind: 'addon' }),
    row('addon_sprites', { product_kind: 'addon' }),
    row('addon_x', { product_kind: 'addon', revoked_at: '2026-11-01T00:00:00Z' }),
    row('pro'),
  ]
  assert.deepEqual(activeAddons(rows, now), ['addon_sprites'])
})
