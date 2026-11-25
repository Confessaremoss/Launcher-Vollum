'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { Button, Card, Field, FormMessage, Select } from '@/components/ui'
import { createKeys } from '@/lib/admin/actions'
import type { FormState } from '@/lib/forms'

export function AdminKeys({ plans }: { plans: Array<{ id: string; name: string }> }) {
  const t = useTranslations('admin')
  const [state, action, pending] = useActionState(createKeys, {} as FormState & { keys?: string[] })
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <form action={action} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <Select label={t('plan')} name="plan">
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Field label={t('days')} name="days" type="number" min={1} max={3650} placeholder={t('daysPlaceholder')} />
          <Field label={t('count')} name="count" type="number" min={1} max={50} defaultValue={1} />
          <Field label={t('note')} name="note" maxLength={200} />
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
