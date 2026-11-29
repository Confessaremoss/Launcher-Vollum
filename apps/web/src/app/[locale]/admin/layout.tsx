import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { DashShell } from '@/components/dash-shell'
import { Card, linkButton } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { requireViewer } from '@/lib/auth/dal'
import { createServerSupabase } from '@/lib/supabase/server'

// Área administrativa. Quem não é admin recebe 404 (nem fica sabendo que existe).
// Admin sem 2FA ativo é mandado ativar: o banco recusa qualquer ação admin sem sessão aal2.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const viewer = await requireViewer('/admin')
  const t = await getTranslations('admin')
  const supabase = await createServerSupabase()
  const { data: status } = await supabase.rpc('admin_status')
  if (status !== 'ok' && status !== 'needs_mfa') notFound()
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
