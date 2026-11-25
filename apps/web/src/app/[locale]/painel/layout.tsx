import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { DashShell } from '@/components/dash-shell'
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
  const nav = [
    { href: '/painel', label: t('overview') },
    { href: '/painel/licencas', label: t('licenses') },
    { href: '/painel/dispositivos', label: t('devices') },
    { href: '/painel/seguranca', label: t('security') },
    { href: '/painel/conta', label: t('account') },
  ]
  return (
    <DashShell
      nav={nav}
      variant="cliente"
      email={viewer.email}
      subtitle={viewer.mfaEnrolled ? '2FA ativo' : 'conta'}
      showAdmin={!!adminStatus && adminStatus !== 'none'}
      signOut={
        <form action={signOut}>
          <button type="submit" className="w-full rounded-md px-3 py-2 text-left text-sm text-ink/60 transition-colors hover:bg-sand/5 hover:text-sand">
            {t('signOut')}
          </button>
        </form>
      }
    >
      {children}
    </DashShell>
  )
}
