import { safeRedirect } from '@vellum/contracts'
import { getLocale, getTranslations } from 'next-intl/server'
import { MfaForm } from '@/components/AuthForms'
import { AuthShell } from '@/components/site/auth-shell'
import { PublicFrame } from '@/components/site/PublicFrame'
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
    <PublicFrame>
      <AuthShell eyebrow="2FA" title={t('mfaTitle')} description={t('mfaCode')}>
        <MfaForm next={next} />
      </AuthShell>
    </PublicFrame>
  )
}
