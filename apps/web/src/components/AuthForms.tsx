'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { Turnstile } from '@/components/Turnstile'
import { Button, Field, FormMessage } from '@/components/ui'
import { signIn, signUp, verifyMfa } from '@/lib/auth/actions'
import type { FormState } from '@/lib/forms'

const initial: FormState = {}

type Captcha = { siteKey?: string; nonce?: string }

export function LoginForm({ next, captcha }: { next: string; captcha: Captcha }) {
  const t = useTranslations('auth')
  const [state, action, pending] = useActionState(signIn, initial)
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label={t('email')} name="email" type="email" autoComplete="email" required />
      <Field label={t('password')} name="password" type="password" autoComplete="current-password" required />
      <Turnstile {...captcha} resetKey={state} />
      <FormMessage>{state.error && t(`errors.${state.error}`)}</FormMessage>
      <Button type="submit" disabled={pending}>{t('login')}</Button>
    </form>
  )
}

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

export function MfaForm({ next }: { next: string }) {
  const t = useTranslations('auth')
  const [state, action, pending] = useActionState(verifyMfa, initial)
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label={t('mfaCode')} name="code" inputMode="numeric" pattern="\d{6}" autoComplete="one-time-code" maxLength={6} required />
      <FormMessage>{state.error && t(`errors.${state.error}`)}</FormMessage>
      <Button type="submit" disabled={pending}>{t('verify')}</Button>
    </form>
  )
}
