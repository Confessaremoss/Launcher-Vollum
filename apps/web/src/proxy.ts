import createMiddleware from 'next-intl/middleware'
import type { NextRequest } from 'next/server'
import { routing } from './i18n/routing'
import { buildCsp, newNonce } from './lib/security/csp'

const handleI18n = createMiddleware(routing)
const siteIsHttps = (process.env.NEXT_PUBLIC_SITE_URL ?? '').startsWith('https://')

/**
 * Só idioma e nonce do CSP. O site não tem área logada (conta e plano ficam no Launcher),
 * então não há sessão para renovar nem permissão para checar aqui.
 */
export async function proxy(request: NextRequest) {
  const nonce = newNonce()
  const csp = buildCsp(nonce, {
    dev: process.env.NODE_ENV !== 'production',
    https: siteIsHttps,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
  })
  request.headers.set('x-nonce', nonce)
  request.headers.set('content-security-policy', csp)
  const response = handleI18n(request)
  response.headers.set('content-security-policy', csp)
  return response
}

export const config = {
  matcher: ['/((?!_next|_vercel|auth/confirm|.*\\..*).*)'],
}
