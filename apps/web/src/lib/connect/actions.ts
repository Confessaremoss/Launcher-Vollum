'use server'

import { redirect } from 'next/navigation'
import { requireViewer } from '@/lib/auth/dal'
import { field, type FormState } from '@/lib/forms'
import { decideConnect } from './api'
import { loopbackCallback } from './loopback'

export async function answerConnect(_: FormState, form: FormData): Promise<FormState> {
  const code = field(form, 'code')
  await requireViewer(`/connect?code=${encodeURIComponent(code)}`)
  const approve = field(form, 'decision') === 'approve'
  const r = await decideConnect(code, approve)
  if (!r.ok) return { error: r.error }
  if (!approve) return { info: 'recusado' }
  // A confirmação vai para o Launcher deste PC (127.0.0.1). Se o link veio de outra pessoa, ela nunca recebe.
  const target = loopbackCallback(r.data.redirect)
  if (!target) return { error: 'falha' }
  redirect(target)
}
