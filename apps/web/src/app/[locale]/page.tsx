import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'

export default async function Home() {
  const t = await getTranslations('home')
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col items-center justify-center gap-8 px-6 text-center">
      <p className="text-xs tracking-[0.6em] text-champagne/70">VELLUM</p>
      <h1 className="text-4xl font-light tracking-wide text-silver">{t('headline')}</h1>
      <p className="text-silver/60">{t('sub')}</p>
      <nav className="flex gap-6 text-sm">
        <Link href="/download" className="rounded-lg bg-champagne px-4 py-2 font-medium text-black hover:bg-champagne/90">{t('download')}</Link>
        <Link href="/cadastro" className="px-2 py-2 text-silver/80 hover:text-champagne">{t('signup')}</Link>
        <Link href="/precos" className="px-2 py-2 text-silver/80 hover:text-champagne">{t('pricing')}</Link>
        <Link href="/login" className="px-2 py-2 text-silver/80 hover:text-champagne">{t('login')}</Link>
      </nav>
    </main>
  )
}
