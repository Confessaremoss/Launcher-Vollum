import 'server-only'
import { cache } from 'react'
import { getLocale } from 'next-intl/server'
import { redirect } from '@/i18n/navigation'
import { createServerSupabase } from '@/lib/supabase/server'
import { decideAccess, type AccessDecision, type Aal, type Viewer } from './access'

/**
 * Camada de acesso: toda página e toda server action do painel chama requireViewer() antes de ler ou escrever.
 * A identidade e o nível (aal) vêm de getClaims() (JWT verificado); se há MFA ativo vem de getUser() (servidor).
 * Nunca getSession(), user_metadata nem os fatores guardados no cookie.
 * O banco reforça a mesma regra (RLS exige aal2 para quem tem MFA).
 */
export const getAccess = cache(async (): Promise<AccessDecision> => {
  const supabase = await createServerSupabase()
  const { data, error } = await supabase.auth.getClaims()
  const claims = data?.claims
  if (error || !claims?.sub) return { kind: 'anon' }
  // Se o usuário tem MFA vem do servidor (getUser valida na rede), nunca do objeto user guardado no cookie.
  const { data: userData, error: userError } = await supabase.auth.getUser()
  const user = userData?.user
  if (user && user.id !== claims.sub) return { kind: 'anon' }
  const nextLevel: Aal | null =
    userError || !user ? null : user.factors?.some((f) => f.status === 'verified') ? 'aal2' : 'aal1'
  return decideAccess({
    claims: {
      sub: claims.sub,
      email: typeof claims.email === 'string' ? claims.email : undefined,
      aal: typeof claims.aal === 'string' ? claims.aal : undefined,
    },
    nextLevel,
  })
})

export async function getViewer(): Promise<Viewer | null> {
  const access = await getAccess()
  return access.kind === 'ok' ? access.viewer : null
}

export async function requireViewer(nextPath = '/painel'): Promise<Viewer> {
  const access = await getAccess()
  const locale = await getLocale()
  const next = encodeURIComponent(nextPath)
  if (access.kind === 'anon') return redirect({ href: `/login?next=${next}`, locale })
  if (access.kind === 'needs_mfa') return redirect({ href: `/mfa?next=${next}`, locale })
  return access.viewer
}
