import { getTranslations } from 'next-intl/server'
import { EnrollMfa } from '@/components/EnrollMfa'
import { Card, Title } from '@/components/ui'
import { requireViewer } from '@/lib/auth/dal'

export default async function Seguranca() {
  const viewer = await requireViewer('/painel/seguranca')
  const t = await getTranslations('panel')
  return (
    <main className="flex flex-col gap-6">
      <Title>{t('security')}</Title>
      <Card>{viewer.mfaEnrolled ? <p data-testid="mfa-status">{t('mfaOn')}</p> : <EnrollMfa />}</Card>
    </main>
  )
}
