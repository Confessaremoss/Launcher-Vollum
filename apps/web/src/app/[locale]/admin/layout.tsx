import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { DashShell } from '@/components/dash-shell'
import { Card, linkButton } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { requireViewer } from '@/lib/auth/dal'
import { createServerSupabase } from '@/lib/supabase/server'

// Área administrativa (fail-closed). Sem login: vai para o login. Logado e não admin (ou falha ao
// conferir): "Acesso negado (403)" sem nada do painel. Admin sem 2FA na sessão é mandado ativar.
// A trava de verdade está no banco: toda RPC admin_* recusa (42501 → 403) quem não é admin com aal2.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const viewer = await requireViewer('/admin')
  const t = await getTranslations('admin')
  const supabase = await createServerSupabase()
  const { data: status, error } = await supabase.rpc('admin_status')
  if (status !== 'ok' && status !== 'needs_mfa') {
    return (
      <main className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col justify-center gap-4 px-6">
        <Card className="flex flex-col gap-3">
          <p className="text-lg font-semibold text-sand">{t('deniedTitle')}</p>
          <p className="text-ink/70">{error ? t('deniedError') : t('deniedBody', { email: viewer.email ?? '' })}</p>
          <Link href="/painel" className={`w-fit ${linkButton('ghost')}`}>{t('nav.back')}</Link>
        </Card>
      </main>
    )
  }
  const nav = [
    { href: '/admin', label: t('nav.overview') },
    { href: '/admin/licencas', label: t('nav.licenses') },
    { href: '/admin/keys', label: t('nav.keys') },
    { href: '/admin/usuarios', label: t('nav.users') },
    { href: '/admin/admins', label: t('nav.admins') },
    { href: '/admin/auditoria', label: t('nav.audit') },
    { href: '/painel', label: t('nav.back'), muted: true },
  ]
  return (
    <DashShell nav={nav} variant="admin" email={viewer.email} subtitle="administrador">
      {status === 'ok' ? (
        children
      ) : (
        <Card className="flex flex-col gap-4">
          <p className="text-lg font-semibold text-sand">{t('needsMfaTitle')}</p>
          <p className="text-ink/70">{t('needsMfaBody')}</p>
          <Link href="/painel/seguranca" className={`w-fit ${linkButton('primary')}`}>{t('needsMfaCta')}</Link>
        </Card>
      )}
    </DashShell>
  )
}
