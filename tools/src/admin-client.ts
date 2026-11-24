import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { GrantPorts } from './grant-plan.ts'

/** Cliente com a chave secreta. Só para ferramentas de linha de comando, nunca no site. */
export function createAdminClient(env: NodeJS.ProcessEnv = process.env): SupabaseClient {
  const url = env.SUPABASE_URL
  const key = env.SUPABASE_SECRET_KEY
  if (!url || !key) throw new Error('defina SUPABASE_URL e SUPABASE_SECRET_KEY em tools/.env')
  if (!key.startsWith('sb_secret_')) throw new Error('SUPABASE_SECRET_KEY precisa ser uma chave sb_secret_ (chaves legadas não são aceitas)')
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

export async function findUserIdByEmail(client: SupabaseClient, email: string): Promise<string | null> {
  const perPage = 1000
  for (let page = 1; ; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage })
    if (error) throw error
    const hit = data.users.find((u) => u.email?.toLowerCase() === email)
    if (hit) return hit.id
    if (data.users.length < perPage) return null
  }
}

export function supabasePorts(client: SupabaseClient): GrantPorts {
  return {
    findUserIdByEmail: (email) => findUserIdByEmail(client, email),
    productExists: async (productId) => {
      const { data, error } = await client.from('products').select('id').eq('id', productId).maybeSingle()
      if (error) throw error
      return data !== null
    },
    insertEntitlement: async (row) => {
      const { data, error } = await client.from('entitlements').insert(row).select('id').single()
      if (error) throw error
      return { id: data.id as string }
    },
  }
}
