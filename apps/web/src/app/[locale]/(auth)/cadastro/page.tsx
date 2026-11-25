import { headers } from 'next/headers'
import { AuthShell } from '@/components/site/auth-shell'
import { PublicFrame } from '@/components/site/PublicFrame'
import { getTranslations } from 'next-intl/server'
import { SignUpForm } from '@/components/AuthForms'
import { Link } from '@/i18n/navigation'
import { env } from '@/lib/security/server-env'

export default async function Cadastro() {
  const t = await getTranslations('auth')
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <PublicFrame>
      <AuthShell
        eyebrow={t('signup')}
        title="Crie a sua conta."
        description="Com a conta você entra no launcher, ativa licenças e gerencia seus PCs."
        footer={<Link href="/login" className="text-sand underline decoration-wine underline-offset-4 hover:decoration-sand">{t('haveAccount')}</Link>}
      >
        <SignUpForm captcha={{ siteKey: env.NEXT_PUBLIC_TURNSTILE_SITE_KEY, nonce }} />
      </AuthShell>
    </PublicFrame>
  )
}
