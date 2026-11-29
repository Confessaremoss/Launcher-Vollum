import { getFormatter, getTranslations } from 'next-intl/server'
import { Card, Title } from '@/components/ui'
import { createServerSupabase } from '@/lib/supabase/server'

type A = { at: string; actor_email: string | null; action: string; target_table: string; target_id: string; data: unknown }

// Auditoria (somente leitura): o audit_log é append-only no banco.
export default async function AdminAudit() {
  const t = await getTranslations('admin')
  const format = await getFormatter()
  const supabase = await createServerSupabase()
  const { data } = await supabase.rpc('admin_audit', { p_limit: 200 })
  const rows = (data ?? []) as A[]
  return (
    <main className="flex flex-col gap-6">
      <Title>{t('nav.audit')}</Title>
      <p className="text-sm text-silver/60">{t('auditExplain')}</p>
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs tabular-nums text-silver/80">
          <thead className="text-silver/50"><tr><th className="py-2 pr-3">{t('when')}</th><th className="pr-3">{t('who')}</th><th className="pr-3">{t('what')}</th><th>{t('target')}</th></tr></thead>
          <tbody className="divide-y divide-champagne/10">
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="whitespace-nowrap py-2 pr-3 font-mono">{format.dateTime(new Date(r.at), { dateStyle: 'short', timeStyle: 'medium' })}</td>
                <td className="pr-3">{r.actor_email ?? 'sistema'}</td>
                <td className="pr-3 font-mono">{r.action}</td>
                <td className="font-mono text-silver/50">{r.target_table}:{r.target_id.slice(0, 8)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </main>
  )
}
