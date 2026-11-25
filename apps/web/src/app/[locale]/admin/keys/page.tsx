import { getTranslations } from 'next-intl/server'
import { AdminKeys } from '@/components/AdminKeys'
import { Title } from '@/components/ui'
import { createServerSupabase } from '@/lib/supabase/server'

export default async function AdminKeysPage() {
  const t = await getTranslations('admin')
  const supabase = await createServerSupabase()
  const { data: plans } = await supabase.from('products').select('id, name').eq('kind', 'plan').neq('id', 'free').order('rank')
  return (
    <main className="flex flex-col gap-6">
      <Title>{t('nav.keys')}</Title>
      <p className="text-sm text-silver/60">{t('keysExplain')}</p>
      <AdminKeys plans={plans ?? []} />
    </main>
  )
}
