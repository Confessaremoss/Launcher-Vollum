import { createServerClient, type CookieOptions } from '@supabase/ssr'
import type { NextRequest } from 'next/server'

export type CookieToSet = { name: string; value: string; options: CookieOptions }

/**
 * Renova o token de sessão ANTES do roteamento de idioma: atualiza os cookies da própria requisição
 * (para a página já ler o token novo) e devolve os Set-Cookie para a resposta. NÃO decide permissão.
 */
export async function refreshSession(request: NextRequest): Promise<CookieToSet[]> {
  const toSet: CookieToSet[] = []
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value, options } of list) {
            request.cookies.set(name, value)
            toSet.push({ name, value, options })
          }
        },
      },
    },
  )
  await supabase.auth.getClaims()
  return toSet
}
