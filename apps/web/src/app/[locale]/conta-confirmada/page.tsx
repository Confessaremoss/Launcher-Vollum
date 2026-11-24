import { getTranslations } from 'next-intl/server'
import { Card, Title } from '@/components/ui'
import { Link } from '@/i18n/navigation'

export default async function ContaConfirmada() {
  const t = await getTranslations('confirmed')
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
      <Title>{t('title')}</Title>
      <Card className="flex flex-col gap-4">
        <p className="text-silver/80" data-testid="confirmed">{t('body')}</p>
        <Link href="/download" className="text-champagne hover:underline">{t('download')}</Link>
      </Card>
    </main>
  )
}
