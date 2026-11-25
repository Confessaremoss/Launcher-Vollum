import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { signOut } from '@/lib/auth/actions'
import { getViewer } from '@/lib/auth/dal'

// Quem protege é cada página (requireViewer com o próprio caminho, para o login voltar ao lugar certo).
// O layout não redireciona: sem viewer, só repassa a página, que redireciona.
export default async function PainelLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer()
  if (!viewer) return <>{children}</>
  const t = await getTranslations('panel')
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-8 px-6 py-10">
      <header className="flex items-center justify-between border-b border-champagne/10 pb-6">
        <Link href="/painel" className="text-sm tracking-[0.5em] text-champagne">VELLUM</Link>
        <nav className="flex items-center gap-6 text-sm text-silver/70">
          <Link href="/painel/conta" className="hover:text-champagne">{t('account')}</Link>
          <Link href="/painel/seguranca" className="hover:text-champagne">{t('security')}</Link>
          <Link href="/painel/dispositivos" className="hover:text-champagne">{t('devices')}</Link>
          <form action={signOut}>
            <Button variant="ghost" type="submit">{t('signOut')}</Button>
          </form>
        </nav>
      </header>
      {children}
    </div>
  )
}
