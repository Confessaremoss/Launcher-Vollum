// Uso: pnpm --filter @vellum/tools grant-plan -- --email gabriel@exemplo.com --product pro [--days 30]
import { existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { createAdminClient, supabasePorts } from './admin-client.ts'
import { grantPlan } from './grant-plan.ts'

const envFile = new URL('../.env', import.meta.url)
if (existsSync(envFile)) process.loadEnvFile(envFile)

const { values } = parseArgs({
  options: { email: { type: 'string' }, product: { type: 'string' }, days: { type: 'string' } },
  strict: true,
})
if (!values.email || !values.product) {
  console.error('uso: grant-plan --email <e-mail> --product <free|pro|studio|enterprise|addon_*> [--days <n>]')
  process.exit(2)
}

try {
  const days = values.days === undefined ? undefined : Number(values.days)
  const r = await grantPlan(supabasePorts(createAdminClient()), { email: values.email, productId: values.product, days })
  console.log(`concedido: ${values.product} → ${values.email} (entitlement ${r.entitlementId})`)
} catch (e) {
  console.error(`erro: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
}
