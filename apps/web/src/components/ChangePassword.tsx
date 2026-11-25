'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { Button, Card, Field, FormMessage } from '@/components/ui'
import { changePassword } from '@/lib/auth/actions'
import type { FormState } from '@/lib/forms'

export function ChangePassword() {
  const t = useTranslations('panel')
  const [state, action, pending] = useActionState(changePassword, {} as FormState)
  return (
    <Card className="flex flex-col gap-4">
      <p className="font-semibold text-champagne">{t('changePassword')}</p>
      <form action={action} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label={t('newPassword')} name="password" type="password" autoComplete="new-password" required />
        <Field label={t('confirmPassword')} name="confirm" type="password" autoComplete="new-password" required />
        <Button type="submit" disabled={pending}>{t('save')}</Button>
      </form>
      <p className="text-xs text-silver/50">{t('passwordRule')}</p>
      <FormMessage>{state.error && t(`pwErrors.${state.error}`)}</FormMessage>
      <FormMessage tone="info">{state.info && t('passwordChanged')}</FormMessage>
    </Card>
  )
}
