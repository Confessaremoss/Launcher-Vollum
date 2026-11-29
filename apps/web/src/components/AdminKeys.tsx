'use client'

import { useTranslations } from 'next-intl'
import { useActionState, useState } from 'react'
import { Button, Card, Field, FormMessage, Select } from '@/components/ui'
import { createKeys } from '@/lib/admin/actions'
import type { FormState } from '@/lib/forms'

export function AdminKeys({ plans, user = null, email = null }: { plans: Array<{ id: string; name: string }>; user?: string | null; email?: string | null }) {
  const t = useTranslations('admin')
  const [state, action, pending] = useActionState(createKeys, {} as FormState & { keys?: string[] })
  const [uses, setUses] = useState('single')
  const [tokens, setTokens] = useState('plan')
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <form action={action} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          {user && <input type="hidden" name="user" value={user} />}
          {user && <p className="text-sm text-champagne sm:col-span-2 lg:col-span-4">{t('keyForUser', { email: email || user })}</p>}
          <Select label={t('plan')} name="plan">
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Field label={t('days')} name="days" type="number" min={1} max={3650} placeholder={t('daysPlaceholder')} />
          <Field label={t('count')} name="count" type="number" min={1} max={50} defaultValue={1} />
          <Field label={t('note')} name="note" maxLength={200} />
          <Select label={t('usesMode')} name="usesMode" value={user ? 'single' : uses} disabled={!!user} onChange={(e) => setUses(e.currentTarget.value)}>
            <option value="single">{t('usesSingle')}</option>
            <option value="multi">{t('usesMulti')}</option>
          </Select>
          {!user && uses === 'multi' ? <Field label={t('maxUses')} name="maxUses" type="number" min={0} max={100000} defaultValue={0} /> : <div className="hidden lg:block" />}
          <Select label={t('tokensMode')} name="tokensMode" value={tokens} onChange={(e) => setTokens(e.currentTarget.value)}>
            <option value="plan">{t('tokensPlan')}</option>
            <option value="unlimited">{t('tokensUnlimited')}</option>
            <option value="amount">{t('tokensAmount')}</option>
          </Select>
          {tokens === 'amount' ? <Field label={t('tokensAmountLabel')} name="tokensAmount" type="number" min={1} max={1000000} required /> : <div className="hidden lg:block" />}
          <Field label={t('redeemBy')} name="redeemBy" type="date" />
          <p className="text-xs text-silver/50 sm:col-span-2 lg:col-span-3">{t('keysAdvancedHint')}</p>
          <Button type="submit" disabled={pending} className="lg:col-span-4">{t('generate')}</Button>
        </form>
        <FormMessage>{state.error && t('error')}</FormMessage>
      </Card>
      {state.keys && state.keys.length > 0 && (
        <Card className="flex flex-col gap-3 border-wine bg-wine/15">
          <p className="font-semibold text-champagne">{t('keysOnce')}</p>
          <textarea
            readOnly
            value={state.keys.join('\n')}
            rows={Math.min(12, state.keys.length + 1)}
            className="rounded-lg border border-champagne/20 bg-black p-3 font-mono text-sm text-champagne"
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button type="button" variant="ghost" className="w-fit" onClick={() => navigator.clipboard.writeText(state.keys!.join('\n'))}>{t('copy')}</Button>
        </Card>
      )}
    </div>
  )
}
