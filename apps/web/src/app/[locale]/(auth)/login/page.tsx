import { safeRedirect } from '@vellum/contracts'
import { headers } from 'next/headers'
import { getTranslations } from 'next-intl/server'
import { LoginForm } from '@/components/AuthForms'
import { Turnstile } from '@/components/Turnstile'
import { Card, Title } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { env } from '@/lib/security/server-env'

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const t = await getTranslations('auth')
  const { next } = await searchParams
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6">
      <Title>{t('login')}</Title>
      <Card>
        <LoginForm next={safeRedirect(next)} captcha={<Turnstile siteKey={env.NEXT_PUBLIC_TURNSTILE_SITE_KEY} nonce={nonce} />} />
      </Card>
      <Link href="/cadastro" className="text-sm text-silver/60 hover:text-champagne">{t('noAccount')}</Link>
    </main>
  )
}
