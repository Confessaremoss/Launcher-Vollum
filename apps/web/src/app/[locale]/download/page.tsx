import { getTranslations } from 'next-intl/server'
import { SiteFooter, SiteHeader } from '@/components/SiteChrome'
import { Card, Eyebrow, linkButton } from '@/components/ui'
import { env } from '@/lib/security/server-env'

export default async function Download() {
  const t = await getTranslations('download')
  const url = env.NEXT_PUBLIC_DOWNLOAD_URL
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex min-h-[70dvh] max-w-xl flex-col justify-center gap-6 px-6 py-20">
        <Eyebrow>WINDOWS</Eyebrow>
        <h1 className="text-4xl font-bold tracking-tight text-champagne">{t('title')}</h1>
        <Card className="flex flex-col gap-4">
          <p className="text-silver/80">{t('body')}</p>
          {url ? (
            <a href={url} className={`w-fit ${linkButton('primary')}`}>{t('button')}</a>
          ) : (
            <p className="text-sm text-silver/50" data-testid="download-soon">{t('soon')}</p>
          )}
          <p className="text-xs text-silver/50">{t('requirements')}</p>
        </Card>
      </main>
      <SiteFooter />
    </>
  )
}
