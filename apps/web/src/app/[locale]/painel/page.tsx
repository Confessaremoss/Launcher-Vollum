import { activeAddons, resolvePlan, type EntitlementRow } from '@vellum/contracts'
import { getTranslations } from 'next-intl/server'
import { Card, Title } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { requireViewer } from '@/lib/auth/dal'
import { createServerSupabase } from '@/lib/supabase/server'

export default async function Painel() {
  await requireViewer('/painel')
  const t = await getTranslations('panel')
  const supabase = await createServerSupabase()
  const { data } = await supabase.from('my_entitlements').select('product_id, product_kind, starts_at, expires_at, revoked_at')
  const rows = (data ?? []) as EntitlementRow[]
  const now = new Date()
  const plan = resolvePlan(rows, now)
  const addons = activeAddons(rows, now)
  return (
    <main className="flex flex-col gap-6">
      <Title>{t('overview')}</Title>
      <Card>
        <p className="text-sm text-silver/60">{t('plan')}</p>
        <p className="mt-1 text-3xl tracking-[0.3em] text-champagne" data-testid="plan">{plan.toUpperCase()}</p>
      </Card>
      <Card>
        <p className="text-sm text-silver/60">{t('addons')}</p>
        <p className="mt-1 text-silver" data-testid="addons">{addons.length ? addons.join(', ') : t('none')}</p>
      </Card>
      <Card className="flex items-center justify-between">
        <p className="text-silver/80">{t('launcherHint')}</p>
        <Link href="/download" className="rounded-lg bg-champagne px-4 py-2 text-sm font-medium text-black hover:bg-champagne/90">{t('launcherDownload')}</Link>
      </Card>
    </main>
  )
}
