import { getFormatter, getTranslations } from 'next-intl/server'
import { RedeemForm, RequestForm } from '@/components/LicenseForms'
import { Badge, Card, Title } from '@/components/ui'
import { requireViewer } from '@/lib/auth/dal'
import { createServerSupabase } from '@/lib/supabase/server'

type Row = {
  id: string
  product_id: string
  status: 'pending' | 'available' | 'rejected' | 'revoked' | 'blocked'
  duration_days: number | null
  key_hint: string | null
  device_id: string | null
  activated_at: string | null
  expires_at: string | null
  created_at: string
  devices: { name: string } | null
}

export default async function Licencas({ searchParams }: { searchParams: Promise<{ plano?: string }> }) {
  await requireViewer('/painel/licencas')
  const { plano } = await searchParams
  const t = await getTranslations('licenses')
  const format = await getFormatter()
  const supabase = await createServerSupabase()
  const [{ data: rows }, { data: plans }] = await Promise.all([
    supabase
      .from('licenses')
      .select('id, product_id, status, duration_days, key_hint, device_id, activated_at, expires_at, created_at, devices(name)')
      .order('created_at', { ascending: false }),
    supabase.from('products').select('id, name').eq('kind', 'plan').neq('id', 'free').order('rank'),
  ])
  const list = (rows ?? []) as unknown as Row[]
  const now = Date.now()
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium' })

  return (
    <main className="flex flex-col gap-6">
      <Title>{t('title')}</Title>
      <p className="text-sm text-silver/60">{t('explain')}</p>
      <RedeemForm />
      <RequestForm plans={plans ?? []} preselect={plano} />

      <div className="flex flex-col gap-3">
        {list.length === 0 && <Card><p className="text-silver/60">{t('empty')}</p></Card>}
        {list.map((l) => {
          const expired = l.expires_at !== null && Date.parse(l.expires_at) <= now
          const state = l.status !== 'available' ? l.status : expired ? 'expired' : l.device_id ? 'active' : 'ready'
          return (
            <Card key={l.id} className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-3">
                  <p className="font-semibold tracking-[0.25em] text-champagne">{l.product_id.toUpperCase()}</p>
                  <Badge tone={state === 'active' ? 'wine' : state === 'ready' ? 'beige' : 'muted'}>{t(`state.${state}`)}</Badge>
                </div>
                <p className="text-xs text-silver/50">
                  {l.key_hint ? `VLM-····-${l.key_hint} · ` : ''}
                  {l.expires_at
                    ? `${t('until')} ${date(l.expires_at)}`
                    : l.duration_days
                      ? t('daysAfterActivation', { days: l.duration_days })
                      : l.status === 'pending' ? t('waiting') : t('lifetime')}
                </p>
              </div>
              <p className="text-sm text-silver/70">
                {l.device_id ? `${t('boundTo')} ${l.devices?.name ?? '—'}` : l.status === 'available' ? t('activateHint') : ''}
              </p>
            </Card>
          )
        })}
      </div>
    </main>
  )
}
