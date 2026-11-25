import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { Logo } from '@/components/SiteChrome'
import { Badge, Card, linkButton } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { requireViewer } from '@/lib/auth/dal'
import { createServerSupabase } from '@/lib/supabase/server'

// Área administrativa. Quem não é admin recebe 404 (nem fica sabendo que existe).
// Admin sem 2FA ativo é mandado ativar: o banco recusa qualquer ação admin sem sessão aal2.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireViewer('/admin')
  const t = await getTranslations('admin')
  const supabase = await createServerSupabase()
  const { data: status } = await supabase.rpc('admin_status')
  if (status !== 'ok' && status !== 'needs_mfa') notFound()
  const links = [
    ['/admin', t('nav.overview')],
    ['/admin/licencas', t('nav.licenses')],
    ['/admin/keys', t('nav.keys')],
    ['/admin/usuarios', t('nav.users')],
  ] as const
  return (
    <div className="mx-auto grid min-h-dvh max-w-7xl gap-8 px-6 py-8 md:grid-cols-[220px_1fr]">
      <aside className="flex flex-col gap-6 md:sticky md:top-8 md:h-[calc(100dvh-4rem)]">
        <Link href="/"><Logo /></Link>
        <Badge>{t('badge')}</Badge>
        <nav className="flex flex-wrap gap-1 text-sm text-silver/70 md:flex-col">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className="rounded-lg px-3 py-2 hover:bg-wine/20 hover:text-champagne">{label}</Link>
          ))}
        </nav>
        <Link href="/painel" className="text-sm text-silver/50 hover:text-champagne md:mt-auto">← {t('nav.back')}</Link>
      </aside>
      <div>
        {status === 'ok' ? (
          children
        ) : (
          <Card className="flex flex-col gap-4">
            <p className="text-lg font-semibold text-champagne">{t('needsMfaTitle')}</p>
            <p className="text-silver/70">{t('needsMfaBody')}</p>
            <Link href="/painel/seguranca" className={`w-fit ${linkButton('primary')}`}>{t('needsMfaCta')}</Link>
          </Card>
        )}
      </div>
    </div>
  )
}
