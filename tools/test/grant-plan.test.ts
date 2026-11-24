import { test } from 'node:test'
import assert from 'node:assert/strict'
import { grantPlan, type GrantPorts, type NewEntitlement } from '../src/grant-plan.ts'

function fakePorts(users: Record<string, string>, products: string[]) {
  const inserted: NewEntitlement[] = []
  const ports: GrantPorts = {
    findUserIdByEmail: async (email) => users[email] ?? null,
    productExists: async (id) => products.includes(id),
    insertEntitlement: async (row) => {
      inserted.push(row)
      return { id: `ent-${inserted.length}` }
    },
  }
  return { ports, inserted }
}
const now = new Date('2026-12-01T12:00:00Z')

test('concede plano sem validade', async () => {
  const { ports, inserted } = fakePorts({ 'a@test.dev': 'u1' }, ['pro'])
  const r = await grantPlan(ports, { email: 'a@test.dev', productId: 'pro' }, now)
  assert.deepEqual(r, { entitlementId: 'ent-1' })
  assert.deepEqual(inserted, [{ user_id: 'u1', product_id: 'pro', source: 'admin', starts_at: now.toISOString(), expires_at: null }])
})

test('days define a validade a partir do mesmo instante de início', async () => {
  const { ports, inserted } = fakePorts({ 'a@test.dev': 'u1' }, ['studio'])
  await grantPlan(ports, { email: 'a@test.dev', productId: 'studio', days: 30 }, now)
  assert.equal(inserted[0]?.expires_at, '2026-12-31T12:00:00.000Z')
  await grantPlan(ports, { email: 'a@test.dev', productId: 'studio', days: 0 }, now)
  assert.equal(inserted[1]?.expires_at, inserted[1]?.starts_at)
})

test('e-mail é normalizado antes da busca', async () => {
  const { ports } = fakePorts({ 'a@test.dev': 'u1' }, ['pro'])
  await assert.doesNotReject(grantPlan(ports, { email: '  A@Test.DEV ', productId: 'pro' }, now))
})

test('usuário inexistente', async () => {
  const { ports, inserted } = fakePorts({}, ['pro'])
  await assert.rejects(grantPlan(ports, { email: 'x@test.dev', productId: 'pro' }, now), { message: 'usuario_nao_encontrado' })
  assert.equal(inserted.length, 0)
})

test('produto inexistente', async () => {
  const { ports, inserted } = fakePorts({ 'a@test.dev': 'u1' }, ['pro'])
  await assert.rejects(grantPlan(ports, { email: 'a@test.dev', productId: 'ultra' }, now), { message: 'produto_invalido' })
  assert.equal(inserted.length, 0)
})

test('days inválido', async () => {
  const { ports } = fakePorts({ 'a@test.dev': 'u1' }, ['pro'])
  for (const days of [-1, 1.5, 3651, Number.NaN]) {
    await assert.rejects(grantPlan(ports, { email: 'a@test.dev', productId: 'pro', days }, now), { message: 'dias_invalidos' })
  }
})
