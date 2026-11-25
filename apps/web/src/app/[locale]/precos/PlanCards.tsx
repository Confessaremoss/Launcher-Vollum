import { getTranslations } from 'next-intl/server'
import { Badge, linkButton } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { createServerSupabase } from '@/lib/supabase/server'

const FEATURED = 'pro'

/** Cards dos planos do catálogo (tabela products). Pedir um plano = solicitar licença no painel. */
export async function PlanCards() {
  const t = await getTranslations('pricing')
  const supabase = await createServerSupabase()
  const { data } = await supabase.from('products').select('id, name, rank').eq('kind', 'plan').order('rank')
  const plans = (data ?? []) as Array<{ id: string; name: string; rank: number }>
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {plans.map((p) => {
        const featured = p.id === FEATURED
        const known = ['free', 'pro', 'studio', 'enterprise'].includes(p.id)
        return (
          <div
            key={p.id}
            className={`relative flex flex-col gap-5 rounded-2xl border p-6 ${featured ? 'border-wine bg-wine/15 shadow-[0_0_50px_-15px] shadow-wine' : 'border-champagne/10 bg-black'}`}
          >
            {featured && <span className="absolute -top-3 left-6"><Badge>{t('featured')}</Badge></span>}
            <p className="text-sm font-semibold tracking-[0.3em] text-champagne" data-testid={`plan-${p.id}`}>{p.name}</p>
            <p className="min-h-10 text-sm text-silver/60">{known ? t(`desc.${p.id}`) : ''}</p>
            <ul className="flex flex-1 flex-col gap-2 text-sm text-silver/75">
              {known &&
                [0, 1, 2].map((n) => (
                  <li key={n} className="flex gap-2"><span className="text-wine brightness-150">✓</span>{t(`features.${p.id}.${n}`)}</li>
                ))}
            </ul>
            <Link
              href={p.id === 'free' ? '/cadastro' : `/painel/licencas?plano=${p.id}`}
              className={linkButton(featured ? 'primary' : 'ghost')}
            >
              {p.id === 'free' ? t('ctaFree') : t('cta')}
            </Link>
          </div>
        )
      })}
    </div>
  )
}
