import { getTranslations } from 'next-intl/server'
import { SiteFooter, SiteHeader } from '@/components/SiteChrome'
import { Eyebrow } from '@/components/ui'
import { PlanCards } from './PlanCards'

export default async function Precos() {
  const t = await getTranslations('pricing')
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex max-w-6xl flex-col gap-10 px-6 py-20">
        <div className="flex flex-col gap-3">
          <Eyebrow>{t('eyebrow')}</Eyebrow>
          <h1 className="text-4xl font-bold tracking-tight text-champagne">{t('title')}</h1>
          <p className="max-w-2xl text-silver/60">{t('howItWorks')}</p>
        </div>
        <PlanCards />
      </main>
      <SiteFooter />
    </>
  )
}
