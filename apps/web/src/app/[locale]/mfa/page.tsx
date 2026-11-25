import { safeRedirect } from '@vellum/contracts'
import { getLocale, getTranslations } from 'next-intl/server'
import { MfaForm } from '@/components/AuthForms'
import { Card, Title } from '@/components/ui'
import { redirect } from '@/i18n/navigation'
import { getAccess } from '@/lib/auth/dal'

export default async function Mfa({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const t = await getTranslations('auth')
  const next = safeRedirect((await searchParams).next)
  const access = await getAccess()
  const locale = await getLocale()
  if (access.kind === 'anon') return redirect({ href: '/login', locale })
  if (access.kind === 'ok') return redirect({ href: next, locale })
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6">
      <Title>{t('mfaTitle')}</Title>
      <Card>
        <MfaForm next={next} />
      </Card>
    </main>
  )
}
