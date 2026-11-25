import { safeRedirect } from '@vellum/contracts'
import type { EmailOtpType } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { env } from '@/lib/security/server-env'
import { createServerSupabase } from '@/lib/supabase/server'

// Só confirmação de e-mail. Recuperação de senha/convite terão fluxo próprio quando existirem.
const TYPES: EmailOtpType[] = ['email', 'signup', 'email_change']

function esc(v: string): string {
  return v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

/**
 * GET só mostra um botão; o token é consumido no POST. Assim, scanners de link de e-mail
 * (que abrem o link antes da pessoa) não queimam o token.
 * Link do e-mail: {{ .SiteURL }}/auth/confirm?token_hash=...&type=email
 */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams
  // Link padrão do Supabase (PKCE): ?code=… só funciona no navegador que fez o cadastro (cookie do verificador),
  // então scanners de e-mail não conseguem usá-lo. O e-mail já foi confirmado pelo Supabase antes de chegar aqui.
  const code = p.get('code')
  if (code) {
    const supabase = await createServerSupabase()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    const base = env.NEXT_PUBLIC_SITE_URL
    return NextResponse.redirect(new URL(error ? '/login?confirmado=1' : safeRedirect(p.get('next')), base), 303)
  }
  const tokenHash = p.get('token_hash') ?? ''
  const type = p.get('type') ?? ''
  const next = safeRedirect(p.get('next'))
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>VELLUM · Confirmar e-mail</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#000000;color:#E9E9E9;font-family:system-ui,sans-serif}
main{display:flex;flex-direction:column;gap:20px;align-items:center}p.brand{letter-spacing:.5em;color:#ECD3B5;margin:0}
button{background:#ECD3B5;color:#000000;border:0;border-radius:8px;padding:12px 20px;font-size:15px;cursor:pointer}</style></head>
<body><main><p class="brand">VELLUM</p><p>Confirme seu e-mail para ativar a conta.</p>
<form method="post"><input type="hidden" name="token_hash" value="${esc(tokenHash)}"><input type="hidden" name="type" value="${esc(type)}">
<input type="hidden" name="next" value="${esc(next)}"><button type="submit">Confirmar e-mail</button></form></main></body></html>`
  return new NextResponse(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    },
  })
}

export async function POST(request: NextRequest) {
  const form = await request.formData()
  const tokenHash = form.get('token_hash')
  const type = form.get('type')
  const next = safeRedirect(typeof form.get('next') === 'string' ? (form.get('next') as string) : null)
  const base = env.NEXT_PUBLIC_SITE_URL
  if (typeof tokenHash === 'string' && tokenHash && typeof type === 'string' && TYPES.includes(type as EmailOtpType)) {
    const supabase = await createServerSupabase()
    const { error } = await supabase.auth.verifyOtp({ type: type as EmailOtpType, token_hash: tokenHash })
    if (!error) return NextResponse.redirect(new URL(next, base), 303)
  }
  return NextResponse.redirect(new URL('/login?erro=link', base), 303)
}
