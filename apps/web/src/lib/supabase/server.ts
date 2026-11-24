import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { env } from '@/lib/security/server-env'

/** Cliente do usuário (chave publishable + cookie de sessão). Tudo passa pelo RLS. */
export async function createServerSupabase() {
  const cookieStore = await cookies()
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) cookieStore.set(name, value, options)
        } catch {
          // Server Components não gravam cookie; o proxy.ts renova a sessão.
        }
      },
    },
  })
}
