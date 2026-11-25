'use client'

import { useTranslations } from 'next-intl'
import { useActionState, useState, useTransition } from 'react'
import { Button, Field, FormMessage } from '@/components/ui'
import { confirmMfaEnroll, startMfaEnroll, type EnrollStart } from '@/lib/auth/actions'
import type { FormState } from '@/lib/forms'

export function EnrollMfa() {
  const t = useTranslations('panel')
  const ta = useTranslations('auth')
  const [enroll, setEnroll] = useState<EnrollStart | null>(null)
  const [starting, start] = useTransition()
  const [state, action, pending] = useActionState(confirmMfaEnroll, {} as FormState)

  if (state.info) return <FormMessage tone="info">{t('mfaOn')}</FormMessage>
  if (!enroll || 'error' in enroll) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-silver/70">{t('mfaExplain')}</p>
        <FormMessage>{enroll && 'error' in enroll && ta(`errors.${enroll.error}`)}</FormMessage>
        <Button disabled={starting} onClick={() => start(async () => setEnroll(await startMfaEnroll()))}>{t('enableMfa')}</Button>
      </div>
    )
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-silver/70">{t('mfaScan')}</p>
      {/* QR em data: URL (SVG gerado pelo Supabase); CSP permite img-src data: */}
      <img src={enroll.qr} alt={t('mfaQrAlt')} width={192} height={192} className="rounded-lg bg-silver p-2" />
      <p className="text-xs text-silver/50">
        {t('mfaManual')} <code data-testid="mfa-secret" className="text-champagne">{enroll.secret}</code>
      </p>
      <input type="hidden" name="factorId" value={enroll.factorId} />
      <Field label={ta('mfaCode')} name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" required />
      <FormMessage>{state.error && ta(`errors.${state.error}`)}</FormMessage>
      <Button type="submit" disabled={pending}>{ta('verify')}</Button>
    </form>
  )
}
