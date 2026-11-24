import { getTranslations } from 'next-intl/server'
import { Card, Title } from '@/components/ui'
import { env } from '@/lib/security/server-env'

export default async function Download() {
  const t = await getTranslations('download')
  const url = env.NEXT_PUBLIC_DOWNLOAD_URL
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-6">
      <Title>{t('title')}</Title>
      <Card className="flex flex-col gap-4">
        <p className="text-silver/80">{t('body')}</p>
        {url ? (
          <a href={url} className="w-fit rounded-lg bg-champagne px-4 py-2 text-sm font-medium text-black hover:bg-champagne/90">
            {t('button')}
          </a>
        ) : (
          <p className="text-sm text-silver/50" data-testid="download-soon">{t('soon')}</p>
        )}
        <p className="text-xs text-silver/50">{t('requirements')}</p>
      </Card>
    </main>
  )
}
