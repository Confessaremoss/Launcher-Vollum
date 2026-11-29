import { getFormatter, getTranslations } from 'next-intl/server'
import { Badge, Button, Card, Title } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { banHwid, revokeAdmin, revokeDeviceAdmin, setBan, setTokens, unbanHwid } from '@/lib/admin/actions'
import { createServerSupabase } from '@/lib/supabase/server'

type U = {
  id: string
  email: string
  created_at: string
  last_sign_in_at: string | null
  banned_at: string | null
  ban_reason: string | null
  is_admin: boolean
  devices: number
  licenses: number
}
type D = {
  id: string; name: string; fingerprint: string; tpm_backed: boolean; created_at: string; last_seen_at: string | null
  revoked_at: string | null; banned: boolean; ban_reason: string | null; accounts: number; licenses: number
}
type Tk = { balance: number | null; unlimited?: boolean; period_start: string | null; ledger: Array<{ action: string; cost: number; balance_after: number; created_at: string }> }

const input = 'rounded-md border border-champagne/15 bg-black px-2 py-1.5 text-xs text-silver outline-none focus:border-wine'

export default async function AdminUsuarios({ searchParams }: { searchParams: Promise<{ q?: string; open?: string }> }) {
  const { q, open } = await searchParams
  const t = await getTranslations('admin')
  const format = await getFormatter()
  const supabase = await createServerSupabase()
  const { data } = await supabase.rpc('admin_list_users', { p_search: q?.slice(0, 100) ?? null })
  const users = (data ?? []) as U[]
  const openId = open && /^[0-9a-f-]{36}$/.test(open) ? open : null
  const devices = openId ? (((await supabase.rpc('admin_list_hwids', { p_user: openId })).data ?? []) as D[]) : []
  const tokens = openId ? ((await supabase.rpc('admin_user_tokens', { p_user: openId })).data as Tk | null) : null
  const date = (iso: string | null) => (iso ? format.dateTime(new Date(iso), { dateStyle: 'short' }) : '—')

  return (
    <main className="flex flex-col gap-6">
      <Title>{t('nav.users')}</Title>
      <form className="flex gap-2">
        <input name="q" defaultValue={q} placeholder={t('search')} className={`${input} flex-1 py-2 text-sm`} />
        <Button type="submit" variant="ghost">{t('searchBtn')}</Button>
      </form>
      {users.map((u) => (
        <Card key={u.id} className="flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <p className="text-silver">{u.email}</p>
                {u.is_admin && <Badge>ADMIN</Badge>}
                {u.banned_at && <Badge tone="beige">{t('banned')}</Badge>}
              </div>
              <p className="text-xs text-silver/50">
                {t('since')} {date(u.created_at)} · {t('lastLogin')} {date(u.last_sign_in_at)} · {u.devices} {t('pcs')} · {u.licenses} {t('activeLicenses')}
              </p>
              {u.ban_reason && <p className="text-xs text-champagne/80">{t('reason')}: {u.ban_reason}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href={`/admin/usuarios?${new URLSearchParams({ ...(q ? { q } : {}), open: u.id })}`} className="rounded-lg border border-champagne/20 px-3 py-2 text-xs text-silver/80 hover:border-wine">{t('viewPcs')}</Link>
              <Link href={`/admin/licencas?user=${u.id}`} className="rounded-lg border border-champagne/20 px-3 py-2 text-xs text-silver/80 hover:border-wine">{t('viewLicenses')}</Link>
              <Link href={`/admin/keys?${new URLSearchParams({ user: u.id, email: u.email })}`} className="rounded-lg border border-champagne/20 px-3 py-2 text-xs text-silver/80 hover:border-wine">{t('newKeyForUser')}</Link>
              {u.is_admin && (
                <form action={revokeAdmin}>
                  <input type="hidden" name="user" value={u.id} />
                  <Button variant="ghost" type="submit">{t('revokeAdmin')}</Button>
                </form>
              )}
              {!u.is_admin && (
                <form action={setBan} className="flex gap-2">
                  <input type="hidden" name="user" value={u.id} />
                  <input type="hidden" name="banned" value={u.banned_at ? 'false' : 'true'} />
                  {!u.banned_at && <input name="reason" placeholder={t('reason')} maxLength={200} className={input} />}
                  <Button variant={u.banned_at ? 'ghost' : 'danger'} type="submit">{u.banned_at ? t('unban') : t('ban')}</Button>
                </form>
              )}
            </div>
          </div>
          <form action={setTokens} className="flex flex-wrap items-center gap-2 border-t border-champagne/10 pt-3">
            <input type="hidden" name="user" value={u.id} />
            <span className="text-xs uppercase tracking-wider text-silver/50">{t('tokens')}</span>
            <select name="mode" defaultValue="set" className={input}>
              <option value="set">{t('modeSet')}</option>
              <option value="add">{t('modeAdd')}</option>
              <option value="zero">{t('modeZero')}</option>
              <option value="unlimited">{t('modeUnlimited')}</option>
              <option value="limited">{t('modeLimited')}</option>
            </select>
            <input name="balance" type="number" min={0} max={1000000} placeholder={t('tokensBalance')} className={`${input} w-28 font-mono tabular-nums`} />
            <input name="reason" placeholder={t('reason')} maxLength={200} className={input} />
            <Button type="submit" variant="ghost">{t('apply')}</Button>
          </form>
          {openId === u.id && (
            <div className="flex flex-col gap-3 border-t border-champagne/10 pt-3">
              <div className="flex flex-col gap-1">
                <p className="text-xs uppercase tracking-wider text-silver/50">{t('tokens')}</p>
                <p className="font-mono text-lg tabular-nums text-silver">{tokens?.unlimited ? '∞' : (tokens?.balance ?? '—')} <span className="text-xs text-silver/50">{tokens?.balance == null && !tokens?.unlimited ? t('tokensNone') : ''}</span></p>
                <p className="text-xs text-silver/50">{t('tokensHow')}</p>
              </div>
              {tokens?.ledger.length ? (
                <ul className="flex flex-col gap-0.5 font-mono text-xs tabular-nums text-silver/60">
                  <li className="text-silver/40">{t('recentSpend')}</li>
                  {tokens.ledger.map((e, i) => <li key={i}>{date(e.created_at)} · {e.action} · {e.cost > 0 ? `-${e.cost}` : '='} · {e.balance_after}</li>)}
                </ul>
              ) : null}
              <ul className="flex flex-col divide-y divide-champagne/10 border-t border-champagne/10">
                {devices.length === 0 && <li className="py-3 text-sm text-silver/50">{t('noPcs')}</li>}
                {devices.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <span className="text-silver/80">
                      {d.name} <span className="text-xs text-silver/40">· {t('fingerprint')} <code className="tabular-nums">{d.fingerprint}</code> · {d.tpm_backed ? 'TPM' : 'sem TPM'} · {d.accounts} {t('accounts')} · {t('lastSeen')} {date(d.last_seen_at)}</span>
                      {d.banned && <span className="ml-2"><Badge tone="beige">{t('hwidBanned')}</Badge></span>}
                      {d.ban_reason && <span className="ml-2 text-xs text-champagne/80">{d.ban_reason}</span>}
                    </span>
                    <span className="flex flex-wrap gap-2">
                      {d.banned ? (
                        <form action={unbanHwid}><input type="hidden" name="device" value={d.id} /><Button variant="ghost" type="submit">{t('unbanHwid')}</Button></form>
                      ) : (
                        <form action={banHwid} className="flex gap-2">
                          <input type="hidden" name="device" value={d.id} />
                          <input name="reason" placeholder={t('reason')} maxLength={200} className={input} />
                          <Button variant="danger" type="submit">{t('banHwid')}</Button>
                        </form>
                      )}
                      {d.revoked_at ? <Badge tone="muted">{t('revoked')}</Badge> : (
                        <form action={revokeDeviceAdmin}><input type="hidden" name="device" value={d.id} /><Button variant="danger" type="submit">{t('disconnectPc')}</Button></form>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      ))}
    </main>
  )
}
