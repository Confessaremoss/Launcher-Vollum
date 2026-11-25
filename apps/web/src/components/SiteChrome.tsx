import { getLocale, getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { linkButton } from './ui'

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid size-8 place-items-center rounded-lg border border-wine/70 bg-wine/25 text-sm font-bold text-champagne shadow-[0_0_18px_-4px] shadow-wine">
        V
      </span>
      <span className="text-sm font-semibold tracking-[0.45em] text-champagne">VELLUM</span>
    </span>
  )
}

export async function SiteHeader() {
  const t = await getTranslations('nav')
  const locale = await getLocale()
  return (
    <header className="sticky top-0 z-40 border-b border-champagne/10 bg-black/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-6">
        <Link href="/" aria-label="VELLUM">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-7 text-sm text-silver/70 md:flex">
          <Link href="/#produto" className="hover:text-champagne">{t('product')}</Link>
          <Link href="/#ferramentas" className="hover:text-champagne">{t('tools')}</Link>
          <Link href="/#fluxo" className="hover:text-champagne">{t('flow')}</Link>
          <Link href="/precos" className="hover:text-champagne">{t('pricing')}</Link>
        </nav>
        <div className="flex items-center gap-3">
          <Link href="/" locale={locale === 'en' ? 'pt-BR' : 'en'} className="rounded-md border border-champagne/15 px-2 py-1 text-[11px] tracking-widest text-silver/60 hover:text-champagne">
            {locale === 'en' ? 'PT' : 'EN'}
          </Link>
          <Link href="/login" className="hidden text-sm text-silver/80 hover:text-champagne sm:inline">{t('login')}</Link>
          <Link href="/cadastro" className={linkButton('primary')}>{t('signup')}</Link>
        </div>
      </div>
    </header>
  )
}

export async function SiteFooter() {
  const t = await getTranslations('nav')
  return (
    <footer className="border-t border-champagne/10">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 py-10 text-sm text-silver/50 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-2">
          <Logo />
          <p className="text-xs tracking-[0.3em] text-silver/40">FIVEM · RAGE · WEAPON WORKFLOW</p>
        </div>
        <div className="flex gap-6">
          <Link href="/precos" className="hover:text-champagne">{t('pricing')}</Link>
          <Link href="/download" className="hover:text-champagne">{t('download')}</Link>
          <Link href="/painel" className="hover:text-champagne">{t('panel')}</Link>
        </div>
      </div>
    </footer>
  )
}
