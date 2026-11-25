import './env'
import { randomBytes } from 'node:crypto'
import { createAdminClient, supabasePorts } from '@vellum/tools/admin-client'
import { grantPlan } from '@vellum/tools/grant-plan'

export const admin = createAdminClient()

export function uniqueEmail(tag: string): string {
  return `${tag}-${Date.now()}-${randomBytes(3).toString('hex')}@test.dev`
}

export const PASSWORD = 'Senha-Teste-12345'

export async function createConfirmedUser(tag: string): Promise<{ id: string; email: string }> {
  const email = uniqueEmail(tag)
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
  if (error) throw error
  return { id: data.user.id, email }
}

export async function addDevice(userId: string, name: string): Promise<string> {
  const { data, error } = await admin
    .from('devices')
    .insert({ user_id: userId, name, public_key: `e2e-${randomBytes(8).toString('hex')}`, tpm_backed: true })
    .select('id')
    .single()
  if (error) throw error
  return data.id as string
}

export async function deviceName(id: string): Promise<string> {
  const { data, error } = await admin.from('devices').select('name').eq('id', id).single()
  if (error) throw error
  return data.name as string
}

export function grant(email: string, productId: string, days?: number) {
  return grantPlan(supabasePorts(admin), { email, productId, days })
}
