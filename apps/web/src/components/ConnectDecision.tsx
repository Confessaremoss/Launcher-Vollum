'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { Button, FormMessage } from '@/components/ui'
import { answerConnect } from '@/lib/connect/actions'
import type { FormState } from '@/lib/forms'

export function ConnectDecision({ code }: { code: string }) {
  const t = useTranslations('connect')
  const [state, action, pending] = useActionState(answerConnect, {} as FormState)
  if (state.info) return <FormMessage tone="info">{t(`info.${state.info}`)}</FormMessage>
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="code" value={code} />
      <FormMessage>{state.error && t(`errors.${state.error}`)}</FormMessage>
      <div className="flex gap-3">
        <Button type="submit" name="decision" value="approve" disabled={pending}>{t('approve')}</Button>
        <Button type="submit" name="decision" value="deny" variant="ghost" disabled={pending}>{t('deny')}</Button>
      </div>
    </form>
  )
}
