import { safeRedirect } from '@vellum/contracts'
import type { EmailOtpType } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { env } from '@/lib/security/server-env'
import { createServerSupabase } from '@/lib/supabase/server'

const TYPES: EmailOtpType[] = ['signup', 'email', 'recovery', 'email_change', 'invite', 'magiclink']

/** Link do e-mail de confirmação: {{ .SiteURL }}/auth/confirm?token_hash=...&type=email */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const tokenHash = params.get('token_hash')
  const type = params.get('type') as EmailOtpType | null
  const next = safeRedirect(params.get('next'))
  const base = env.NEXT_PUBLIC_SITE_URL
  if (tokenHash && type && TYPES.includes(type)) {
    const supabase = await createServerSupabase()
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
    if (!error) return NextResponse.redirect(new URL(next, base))
  }
  return NextResponse.redirect(new URL('/login?erro=link', base))
}
