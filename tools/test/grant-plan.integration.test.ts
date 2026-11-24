// Integração contra o Supabase local. Roda só com SUPABASE_URL/SUPABASE_SECRET_KEY no ambiente
// (ex.: `supabase status -o env` → tools/.env). Sem eles, é pulado.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'

const envFile = new URL('../.env', import.meta.url)
if (existsSync(envFile)) process.loadEnvFile(envFile)
const enabled = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY)

test('grantPlan grava o direito de acesso e a auditoria no banco real', { skip: !enabled && 'sem Supabase local' }, async () => {
  const { createAdminClient, supabasePorts } = await import('../src/admin-client.ts')
  const { grantPlan } = await import('../src/grant-plan.ts')
  const client = createAdminClient()
  const email = `grant-${Date.now()}@test.dev`
  const { data, error } = await client.auth.admin.createUser({ email, password: 'Senha-Teste-123', email_confirm: true })
  assert.ifError(error)
  try {
    const { entitlementId } = await grantPlan(supabasePorts(client), { email, productId: 'pro', days: 30 })
    const ent = await client.from('entitlements').select('user_id, product_id, source, expires_at').eq('id', entitlementId).single()
    assert.ifError(ent.error)
    assert.equal(ent.data.user_id, data.user.id)
    assert.equal(ent.data.source, 'admin')
    assert.ok(ent.data.expires_at)
    const audit = await client.from('audit_log').select('action').eq('target_id', entitlementId)
    assert.ifError(audit.error)
    assert.deepEqual(audit.data.map((a) => a.action), ['entitlements.insert'])
    await assert.rejects(grantPlan(supabasePorts(client), { email, productId: 'ultra' }), { message: 'produto_invalido' })
  } finally {
    await client.auth.admin.deleteUser(data.user.id)
  }
})
