'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { Button, Card, Field, FormMessage, Select } from '@/components/ui'
import type { FormState } from '@/lib/forms'
import { redeemKey, requestLicense } from '@/lib/licenses/actions'

export function RedeemForm() {
  const t = useTranslations('licenses')
  const [state, action, pending] = useActionState(redeemKey, {} as FormState)
  return (
    <Card className="flex flex-col gap-4">
      <p className="font-semibold text-champagne">{t('redeemTitle')}</p>
      <form action={action} className="flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <Field label={t('keyLabel')} name="key" placeholder="VLM-XXXX-XXXX-XXXX-XXXX" autoComplete="off" spellCheck={false} required />
        </div>
        <Button type="submit" disabled={pending}>{t('redeem')}</Button>
      </form>
      <FormMessage>{state.error && t(`errors.${state.error}`)}</FormMessage>
      <FormMessage tone="info">{state.info && t(`info.${state.info}`)}</FormMessage>
    </Card>
  )
}

export function RequestForm({ plans, preselect }: { plans: Array<{ id: string; name: string }>; preselect?: string }) {
  const t = useTranslations('licenses')
  const [state, action, pending] = useActionState(requestLicense, {} as FormState)
  return (
    <Card className="flex flex-col gap-4">
      <p className="font-semibold text-champagne">{t('requestTitle')}</p>
      <p className="text-sm text-silver/60">{t('requestExplain')}</p>
      <form action={action} className="grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
        <Select label={t('plan')} name="plan" defaultValue={preselect}>
          {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Field label={t('note')} name="note" maxLength={200} placeholder={t('notePlaceholder')} />
        <Button type="submit" disabled={pending}>{t('request')}</Button>
      </form>
      <FormMessage>{state.error && t(`errors.${state.error}`)}</FormMessage>
      <FormMessage tone="info">{state.info && t(`info.${state.info}`)}</FormMessage>
    </Card>
  )
}
