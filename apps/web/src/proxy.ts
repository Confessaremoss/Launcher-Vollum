import createMiddleware from 'next-intl/middleware'
import type { NextRequest } from 'next/server'
import { routing } from './i18n/routing'
import { buildCsp, newNonce } from './lib/security/csp'
import { refreshSession } from './lib/supabase/proxy'

const handleI18n = createMiddleware(routing)
const siteIsHttps = (process.env.NEXT_PUBLIC_SITE_URL ?? '').startsWith('https://')

/**
 * Só três coisas aqui: renovação do cookie de sessão, nonce do CSP e idioma.
 * Nenhuma checagem de permissão (CVE-2025-29927): isso fica em lib/auth/dal.ts, junto dos dados.
 */
export async function proxy(request: NextRequest) {
  // 1) Sessão primeiro: o next-intl copia os headers da requisição já com o cookie novo.
  const cookies = await refreshSession(request)

  // 2) Nonce: vai na requisição (o Next aplica nos <script>) e no header da resposta.
  const nonce = newNonce()
  const csp = buildCsp(nonce, {
    dev: process.env.NODE_ENV !== 'production',
    https: siteIsHttps,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
  })
  request.headers.set('x-nonce', nonce)
  request.headers.set('content-security-policy', csp)

  // 3) Idioma.
  const response = handleI18n(request)
  for (const { name, value, options } of cookies) response.cookies.set(name, value, options)
  response.headers.set('content-security-policy', csp)
  return response
}

export const config = {
  matcher: ['/((?!_next|_vercel|auth/confirm|.*\\..*).*)'],
}
