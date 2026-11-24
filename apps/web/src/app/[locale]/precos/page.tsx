import { getTranslations } from 'next-intl/server'
import { Card, Title } from '@/components/ui'
import { createServerSupabase } from '@/lib/supabase/server'

export default async function Precos() {
  const t = await getTranslations('pricing')
  const supabase = await createServerSupabase()
  const { data: plans } = await supabase.from('products').select('id, name, rank').eq('kind', 'plan').order('rank')
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-8 px-6 py-16">
      <Title>{t('title')}</Title>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(plans ?? []).map((p) => (
          <Card key={p.id}>
            <p className="text-lg tracking-widest text-champagne" data-testid={`plan-${p.id}`}>{p.name}</p>
          </Card>
        ))}
      </div>
      <p className="text-sm text-silver/50">{t('soon')}</p>
    </main>
  )
}
