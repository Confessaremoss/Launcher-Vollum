import { getTranslations } from 'next-intl/server'
import { AdminKeys } from '@/components/AdminKeys'
import { Title } from '@/components/ui'
import { createServerSupabase } from '@/lib/supabase/server'

export default async function AdminKeysPage({ searchParams }: { searchParams: Promise<{ user?: string; email?: string }> }) {
  const sp = await searchParams
  const user = sp.user && /^[0-9a-f-]{36}$/.test(sp.user) ? sp.user : null
  const t = await getTranslations('admin')
  const supabase = await createServerSupabase()
  const { data: plans } = await supabase.from('products').select('id, name').eq('kind', 'plan').order('rank')
  return (
    <main className="flex flex-col gap-6">
      <Title>{t('nav.keys')}</Title>
      <p className="text-sm text-silver/60">{t('keysExplain')}</p>
      <AdminKeys plans={plans ?? []} user={user} email={user ? (sp.email ?? '').slice(0, 254) : null} />
    </main>
  )
}
