'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { Turnstile } from '@/components/Turnstile'
import { Button, Field, FormMessage } from '@/components/ui'
import { signUp } from '@/lib/auth/actions'
import type { FormState } from '@/lib/forms'

type Captcha = { siteKey?: string; nonce?: string }
const initial: FormState = {}

export function SignUpForm({ captcha }: { captcha: Captcha }) {
  const t = useTranslations('auth')
  const [state, action, pending] = useActionState(signUp, initial)
  if (state.info) return <FormMessage tone="info">{t(`info.${state.info}`)}</FormMessage>
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label={t('email')} name="email" type="email" autoComplete="email" required />
      <Field label={t('password')} name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required />
      <p className="text-xs text-silver/50">{t('passwordRule')}</p>
      <Turnstile {...captcha} resetKey={state} />
      <FormMessage>{state.error && t(`errors.${state.error}`)}</FormMessage>
      <Button type="submit" disabled={pending}>{t('signup')}</Button>
    </form>
  )
}
