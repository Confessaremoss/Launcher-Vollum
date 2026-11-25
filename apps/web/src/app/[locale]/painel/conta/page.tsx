import { getTranslations } from 'next-intl/server'
import { ChangePassword } from '@/components/ChangePassword'
import { Card, Title } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { requireViewer } from '@/lib/auth/dal'

export default async function Conta() {
  const viewer = await requireViewer('/painel/conta')
  const t = await getTranslations('panel')
  return (
    <main className="flex flex-col gap-6">
      <Title>{t('account')}</Title>
      <Card className="flex flex-col gap-3">
        <p className="text-sm text-silver/60">{t('email')}</p>
        <p className="text-silver" data-testid="email">{viewer.email}</p>
        <p className="text-sm text-silver/60">{t('mfa')}</p>
        <p className="text-silver" data-testid="mfa-status">{viewer.mfaEnrolled ? t('mfaOn') : t('mfaOff')}</p>
        {!viewer.mfaEnrolled && <Link href="/painel/seguranca" className="text-sm text-champagne hover:underline">{t('enableMfa')}</Link>}
      </Card>
      <ChangePassword />
    </main>
  )
}
