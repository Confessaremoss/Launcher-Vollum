import { getFormatter, getTranslations } from 'next-intl/server'
import { DeviceRow } from '@/components/DeviceRow'
import { Card, Title } from '@/components/ui'
import { requireViewer } from '@/lib/auth/dal'
import { createServerSupabase } from '@/lib/supabase/server'

export default async function Dispositivos() {
  await requireViewer('/painel/dispositivos')
  const t = await getTranslations('panel')
  const format = await getFormatter()
  const supabase = await createServerSupabase()
  const { data } = await supabase
    .from('devices')
    .select('id, name, tpm_backed, created_at, last_seen_at, revoked_at')
    .order('created_at', { ascending: false })
  const devices = data ?? []
  return (
    <main className="flex flex-col gap-6">
      <Title>{t('devices')}</Title>
      {devices.length === 0 && <Card><p className="text-silver/60">{t('noDevices')}</p></Card>}
      {devices.map((d) => (
        <DeviceRow
          key={d.id}
          device={{
            id: d.id,
            name: d.name,
            tpm: d.tpm_backed,
            revoked: d.revoked_at !== null,
            created: format.dateTime(new Date(d.created_at), { dateStyle: 'medium' }),
            lastSeen: d.last_seen_at ? format.relativeTime(new Date(d.last_seen_at)) : null,
          }}
        />
      ))}
    </main>
  )
}
