import { safeRedirect } from '@vellum/contracts'
import { headers } from 'next/headers'
import { AuthShell } from '@/components/site/auth-shell'
import { PublicFrame } from '@/components/site/PublicFrame'
import { getTranslations } from 'next-intl/server'
import { LoginForm } from '@/components/AuthForms'
import { Link } from '@/i18n/navigation'
import { env } from '@/lib/security/server-env'

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const t = await getTranslations('auth')
  const { next } = await searchParams
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <PublicFrame>
      <AuthShell
        eyebrow={t('login')}
        title="Bem-vindo de volta."
        description="Use o e-mail da sua conta VELLUM."
        footer={<Link href="/cadastro" className="text-sand underline decoration-wine underline-offset-4 hover:decoration-sand">{t('noAccount')}</Link>}
      >
        <LoginForm next={safeRedirect(next)} captcha={{ siteKey: env.NEXT_PUBLIC_TURNSTILE_SITE_KEY, nonce }} />
      </AuthShell>
    </PublicFrame>
  )
}
