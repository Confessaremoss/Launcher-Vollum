'use server'

import { requireViewer } from '@/lib/auth/dal'
import { field, type FormState } from '@/lib/forms'
import { decideConnect } from './api'

export async function answerConnect(_: FormState, form: FormData): Promise<FormState> {
  const code = field(form, 'code')
  await requireViewer(`/connect?code=${encodeURIComponent(code)}`)
  const approve = field(form, 'decision') === 'approve'
  const r = await decideConnect(code, approve)
  if (!r.ok) return { error: r.error }
  return { info: approve ? 'aprovado' : 'recusado' }
}
