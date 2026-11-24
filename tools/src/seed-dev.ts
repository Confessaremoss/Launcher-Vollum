// Cria o usuário de desenvolvimento e dois dispositivos falsos. SÓ roda contra o Supabase local.
// Uso: pnpm --filter @vellum/tools seed-dev
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createAdminClient, findUserIdByEmail } from './admin-client.ts'

const envFile = new URL('../.env', import.meta.url)
if (existsSync(envFile)) process.loadEnvFile(envFile)

const url = new URL(process.env.SUPABASE_URL ?? '')
if (!['127.0.0.1', 'localhost'].includes(url.hostname)) {
  console.error('seed-dev só roda contra o Supabase local (127.0.0.1/localhost).')
  process.exit(1)
}

const email = 'dev@vellum.local'
const client = createAdminClient()
let userId = await findUserIdByEmail(client, email)
if (!userId) {
  const password = process.env.DEV_PASSWORD ?? `Dev-${randomBytes(9).toString('base64url')}1a`
  const { data, error } = await client.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  userId = data.user.id
  console.log(`usuário criado: ${email} / senha: ${password}`)
} else {
  console.log(`usuário já existe: ${email}`)
}

const { count, error: countError } = await client.from('devices').select('id', { count: 'exact', head: true }).eq('user_id', userId)
if (countError) throw countError
if (!count) {
  const { error } = await client.from('devices').insert([
    { user_id: userId, name: 'PC principal', public_key: `dev-${randomBytes(16).toString('hex')}`, tpm_backed: true },
    { user_id: userId, name: 'Notebook', public_key: `dev-${randomBytes(16).toString('hex')}`, tpm_backed: false },
  ])
  if (error) throw error
  console.log('2 dispositivos de teste criados')
}
