import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { Logo } from '@/components/SiteChrome'
import { Button } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { signOut } from '@/lib/auth/actions'
import { getViewer } from '@/lib/auth/dal'
import { createServerSupabase } from '@/lib/supabase/server'

// Quem protege é cada página (requireViewer com o próprio caminho, para o login voltar ao lugar certo).
// O layout não redireciona: sem viewer, só repassa a página, que redireciona.
export default async function PainelLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer()
  if (!viewer) return <>{children}</>
  const t = await getTranslations('panel')
  const supabase = await createServerSupabase()
  const { data: adminStatus } = await supabase.rpc('admin_status')
  const links = [
    ['/painel', t('overview')],
    ['/painel/licencas', t('licenses')],
    ['/painel/dispositivos', t('devices')],
    ['/painel/seguranca', t('security')],
    ['/painel/conta', t('account')],
  ] as const
  return (
    <div className="mx-auto grid min-h-dvh max-w-6xl gap-8 px-6 py-8 md:grid-cols-[220px_1fr]">
      <aside className="flex flex-col gap-8 md:sticky md:top-8 md:h-[calc(100dvh-4rem)]">
        <Link href="/"><Logo /></Link>
        <nav className="flex flex-wrap gap-1 text-sm text-silver/70 md:flex-col">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className="rounded-lg px-3 py-2 hover:bg-wine/20 hover:text-champagne">{label}</Link>
          ))}
          {adminStatus && adminStatus !== 'none' && (
            <Link href="/admin" className="mt-2 rounded-lg border border-wine/60 bg-wine/20 px-3 py-2 text-champagne hover:brightness-125">{t('admin')}</Link>
          )}
        </nav>
        <form action={signOut} className="md:mt-auto">
          <Button variant="ghost" type="submit" className="w-full">{t('signOut')}</Button>
        </form>
      </aside>
      <div>{children}</div>
    </div>
  )
}
