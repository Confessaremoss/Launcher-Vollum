import './env'
import { randomBytes } from 'node:crypto'
import { createAdminClient } from '@vellum/tools/admin-client'

export const admin = createAdminClient()
export const PASSWORD = 'Senha-Teste-12345'

export function uniqueEmail(tag: string): string {
  return `${tag}-${Date.now()}-${randomBytes(3).toString('hex')}@test.dev`
}

export async function createConfirmedUser(tag: string): Promise<{ id: string; email: string }> {
  const email = uniqueEmail(tag)
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
  if (error) throw error
  return { id: data.user.id, email }
}
