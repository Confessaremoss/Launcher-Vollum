import { getFormatter, getTranslations } from 'next-intl/server'
import { Badge, Button, Card, Title } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { blockLicense, decideLicense, resetHwid, revokeLicense, setTokens, updateKey, updateLicense } from '@/lib/admin/actions'
import { createServerSupabase } from '@/lib/supabase/server'

type L = {
  id: string
  key_hint: string | null
  product_id: string
  duration_days: number | null
  status: 'pending' | 'available' | 'rejected' | 'revoked' | 'blocked'
  state: 'active' | 'blocked' | 'revoked' | 'expired' | 'pending' | 'rejected'
  user_id: string | null
  email: string | null
  device_id: string | null
  device_name: string | null
  note: string | null
  created_at: string
  activated_at: string | null
  expires_at: string | null
  max_uses: number
  uses: number
  parent_id: string | null
  tokens_mode: 'plan' | 'unlimited' | 'amount'
  tokens_amount: number | null
  redeem_by: string | null
  discord: boolean
}

const FILTERS = ['active', 'pending', 'blocked', 'expired', 'revoked', 'rejected'] as const
const input = 'rounded-md border border-champagne/15 bg-black px-2 py-1.5 text-xs text-silver outline-none focus:border-wine'

export default async function AdminLicencas({ searchParams }: { searchParams: Promise<{ status?: string; user?: string }> }) {
  const sp = await searchParams
  const status = FILTERS.find((f) => f === sp.status) ?? null
  const t = await getTranslations('admin')
  const format = await getFormatter()
  const supabase = await createServerSupabase()
  const [{ data }, { data: plans }] = await Promise.all([
    supabase.rpc('admin_list_licenses_v2', { p_state: status, p_user: sp.user && /^[0-9a-f-]{36}$/.test(sp.user) ? sp.user : null }),
    supabase.from('products').select('id, name').eq('kind', 'plan').neq('id', 'free').order('rank'),
  ])
  const list = (data ?? []) as L[]
  const date = (iso: string | null) => (iso ? format.dateTime(new Date(iso), { dateStyle: 'short', timeStyle: 'short' }) : '—')

  return (
    <main className="flex flex-col gap-6">
      <Title>{t('nav.licenses')}</Title>
      <nav className="flex flex-wrap gap-2 text-sm">
        <Link href="/admin/licencas" className={`rounded-full border px-3 py-1 ${!status ? 'border-wine bg-wine/25 text-champagne' : 'border-champagne/15 text-silver/60'}`}>{t('filters.all')}</Link>
        {FILTERS.map((f) => (
          <Link key={f} href={`/admin/licencas?status=${f}`} className={`rounded-full border px-3 py-1 ${status === f ? 'border-wine bg-wine/25 text-champagne' : 'border-champagne/15 text-silver/60'}`}>
            {t(`filters.${f}`)}
          </Link>
        ))}
      </nav>
      {list.length === 0 && <Card><p className="text-silver/60">{t('noLicenses')}</p></Card>}
      {list.map((l) => (
        <Card key={l.id} className="flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-3">
                <p className="font-semibold tracking-[0.25em] text-champagne">{l.product_id.toUpperCase()}</p>
                <Badge tone={l.state === 'pending' || l.state === 'blocked' ? 'wine' : l.state === 'active' ? 'beige' : 'muted'}>{t(`filters.${l.state}`)}</Badge>
                {l.tokens_mode !== 'plan' && <Badge tone="beige">{l.tokens_mode === 'unlimited' ? t('tokensUnlimitedBadge') : `+${l.tokens_amount} TOKENS`}</Badge>}
                {l.discord && <Badge tone="muted">{t('discordKey')}</Badge>}
              </div>
              <p className="text-xs text-silver/50">
                {l.key_hint ? `VLM-····-${l.key_hint}` : t('requested')} · {l.email ?? t('noOwner')} · {t('created')} {date(l.created_at)}
              </p>
              {l.max_uses !== 1 && <p className="font-mono text-xs tabular-nums text-silver/70">{t('uses')}: {l.uses} / {l.max_uses === 0 ? '∞' : l.max_uses}{l.redeem_by ? ` · ${t('redeemBy')}: ${date(l.redeem_by)}` : ''}</p>}
              {l.max_uses === 1 && l.redeem_by && !l.user_id && <p className="text-xs text-silver/60">{t('redeemBy')}: {date(l.redeem_by)}</p>}
              {l.parent_id && <p className="text-xs text-silver/50">{t('fromTemplate')}</p>}
              {l.note && <p className="text-xs text-silver/60">“{l.note}”</p>}
            </div>
            <div className="text-right text-xs text-silver/60">
              <p>{t('hwid')}: <span className="text-silver">{l.device_name ?? t('notBound')}</span></p>
              <p>{t('expires')}: <span className="text-silver">{l.expires_at ? date(l.expires_at) : l.duration_days ? t('daysPending', { days: l.duration_days }) : t('lifetime')}</span></p>
            </div>
          </div>

          {l.status === 'pending' && (
            <form action={decideLicense} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={l.id} />
              <input name="days" type="number" min={1} max={3650} placeholder={t('daysPlaceholder')} className={`${input} w-40`} />
              <Button name="decision" value="approve" type="submit">{t('approve')}</Button>
              <Button name="decision" value="reject" variant="ghost" type="submit">{t('reject')}</Button>
            </form>
          )}

          {(l.status === 'available' || l.status === 'blocked') && (
            <div className="flex flex-col gap-3 border-t border-champagne/10 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                {l.status === 'available' && (
                  <form action={updateLicense} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={l.id} />
                    <select name="plan" defaultValue="" className={input}>
                      <option value="">{t('keepPlan')}</option>
                      {(plans ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <input name="addDays" type="number" min={-3650} max={3650} placeholder={t('addDays')} className={`${input} w-28`} />
                    <label className="flex items-center gap-1 text-xs text-silver/60"><input type="checkbox" name="lifetime" /> {t('lifetime')}</label>
                    <Button variant="ghost" type="submit">{t('save')}</Button>
                  </form>
                )}
                {l.device_id && (
                  <form action={resetHwid}>
                    <input type="hidden" name="id" value={l.id} />
                    <Button variant="ghost" type="submit">{t('resetHwid')}</Button>
                  </form>
                )}
                <form action={blockLicense}>
                  <input type="hidden" name="id" value={l.id} />
                  <input type="hidden" name="blocked" value={l.status === 'blocked' ? 'false' : 'true'} />
                  <Button variant="ghost" type="submit">{l.status === 'blocked' ? t('unblock') : t('block')}</Button>
                </form>
                <form action={revokeLicense}>
                  <input type="hidden" name="id" value={l.id} />
                  <Button variant="danger" type="submit">{t('revoke')}</Button>
                </form>
              </div>
              {!l.activated_at && (
                <form action={updateKey} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={l.id} />
                  <span className="text-xs uppercase tracking-wider text-silver/50">{t('tokensMode')}</span>
                  <select name="tokensMode" defaultValue={l.tokens_mode} className={input}>
                    <option value="plan">{t('tokensPlan')}</option>
                    <option value="unlimited">{t('tokensUnlimited')}</option>
                    <option value="amount">{t('tokensAmount')}</option>
                  </select>
                  <input name="tokensAmount" type="number" min={1} max={1000000} defaultValue={l.tokens_amount ?? ''} placeholder={t('tokensAmountLabel')} className={`${input} w-32 font-mono tabular-nums`} />
                  {l.max_uses !== 1 && <input name="maxUses" type="number" min={0} max={100000} defaultValue={l.max_uses} title={t('maxUses')} className={`${input} w-24 font-mono tabular-nums`} />}
                  <Button variant="ghost" type="submit">{t('saveKey')}</Button>
                </form>
              )}
              {l.user_id && (
                <form action={setTokens} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="user" value={l.user_id} />
                  <span className="text-xs uppercase tracking-wider text-silver/50">{t('ownerTokens')}</span>
                  <select name="mode" defaultValue="add" className={input}>
                    <option value="set">{t('modeSet')}</option>
                    <option value="add">{t('modeAdd')}</option>
                    <option value="zero">{t('modeZero')}</option>
                    <option value="unlimited">{t('modeUnlimited')}</option>
                    <option value="limited">{t('modeLimited')}</option>
                  </select>
                  <input name="balance" type="number" min={0} max={1000000} placeholder={t('tokensBalance')} className={`${input} w-28 font-mono tabular-nums`} />
                  <input name="reason" placeholder={t('reason')} maxLength={200} className={input} />
                  <Button variant="ghost" type="submit">{t('apply')}</Button>
                </form>
              )}
            </div>
          )}
        </Card>
      ))}
    </main>
  )
}
