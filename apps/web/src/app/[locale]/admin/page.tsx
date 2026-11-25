import { getTranslations } from 'next-intl/server'
import { Card, linkButton, Title } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { createServerSupabase } from '@/lib/supabase/server'

type Overview = { users: number; banned: number; devices: number; pending: number; active: number; unused_keys: number }

export default async function AdminHome() {
  const t = await getTranslations('admin')
  const supabase = await createServerSupabase()
  const { data } = await supabase.rpc('admin_overview')
  const o = (data ?? {}) as Partial<Overview>
  const stats = [
    ['pending', o.pending, '/admin/licencas?status=pending'],
    ['active', o.active, '/admin/licencas?status=available'],
    ['unused_keys', o.unused_keys, '/admin/keys'],
    ['users', o.users, '/admin/usuarios'],
    ['devices', o.devices, '/admin/usuarios'],
    ['banned', o.banned, '/admin/usuarios'],
  ] as const
  return (
    <main className="flex flex-col gap-6">
      <Title>{t('nav.overview')}</Title>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map(([k, v, href]) => (
          <Link key={k} href={href}>
            <Card className={`transition hover:border-wine ${k === 'pending' && (v ?? 0) > 0 ? 'border-wine bg-wine/20' : ''}`}>
              <p className="text-xs tracking-[0.25em] text-silver/50 uppercase">{t(`stats.${k}`)}</p>
              <p className="mt-2 text-4xl font-bold text-champagne">{v ?? 0}</p>
            </Card>
          </Link>
        ))}
      </div>
      <div className="flex gap-3">
        <Link href="/admin/licencas?status=pending" className={linkButton('primary')}>{t('reviewPending')}</Link>
        <Link href="/admin/keys" className={linkButton('ghost')}>{t('nav.keys')}</Link>
      </div>
    </main>
  )
}
