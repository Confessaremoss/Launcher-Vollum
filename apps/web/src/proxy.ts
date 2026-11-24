import createMiddleware from 'next-intl/middleware'
import type { NextRequest } from 'next/server'
import { routing } from './i18n/routing'
import { buildCsp, newNonce } from './lib/security/csp'
import { refreshSession } from './lib/supabase/proxy'

const handleI18n = createMiddleware(routing)

/**
 * Só três coisas aqui: idioma, renovação do cookie de sessão e nonce do CSP.
 * Nenhuma checagem de permissão (CVE-2025-29927): isso fica em lib/auth/dal.ts, junto dos dados.
 */
export async function proxy(request: NextRequest) {
  const nonce = newNonce()
  const csp = buildCsp(nonce, {
    dev: process.env.NODE_ENV !== 'production',
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
  })
  request.headers.set('x-nonce', nonce)
  request.headers.set('content-security-policy', csp)

  const response = handleI18n(request)
  await refreshSession(request, response)
  response.headers.set('content-security-policy', csp)
  return response
}

export const config = {
  matcher: ['/((?!_next|_vercel|auth/confirm|.*\\..*).*)'],
}
