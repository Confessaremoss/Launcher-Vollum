import { getTranslations } from 'next-intl/server'
import { Badge, Button, Card, Title } from '@/components/ui'
import { grantAdmin, revokeAdmin } from '@/lib/admin/actions'
import { createServerSupabase } from '@/lib/supabase/server'

type U = { id: string; email: string; is_admin: boolean; banned_at: string | null }
const input = 'rounded-md border border-champagne/15 bg-black px-2 py-1.5 text-xs text-silver outline-none focus:border-wine'

// Gestão de admins. O banco (admin_grant/admin_revoke) confere de novo se quem chama é admin com 2FA.
export default async function AdminAdmins() {
  const t = await getTranslations('admin')
  const supabase = await createServerSupabase()
  const { data } = await supabase.rpc('admin_list_users', { p_search: null })
  const admins = ((data ?? []) as U[]).filter((u) => u.is_admin)
  return (
    <main className="flex flex-col gap-6">
      <Title>{t('adminsTitle')}</Title>
      <p className="text-sm text-silver/60">{t('adminsExplain')}</p>
      <form action={grantAdmin} className="flex gap-2">
        <input name="email" type="email" required maxLength={254} placeholder={t('email')} className={`${input} flex-1 py-2 text-sm`} />
        <Button type="submit">{t('grant')}</Button>
      </form>
      <Card className="flex flex-col divide-y divide-champagne/10">
        {admins.map((u) => (
          <div key={u.id} className="flex items-center justify-between gap-3 py-3">
            <span className="flex items-center gap-2 text-silver">{u.email} <Badge>ADMIN</Badge></span>
            <form action={revokeAdmin}>
              <input type="hidden" name="user" value={u.id} />
              <Button variant="ghost" type="submit">{t('revokeAdmin')}</Button>
            </form>
          </div>
        ))}
      </Card>
    </main>
  )
}
