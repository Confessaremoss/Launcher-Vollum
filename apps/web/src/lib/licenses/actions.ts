'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod/v4'
import { requireViewer } from '@/lib/auth/dal'
import { field, type FormState } from '@/lib/forms'
import { createServerSupabase } from '@/lib/supabase/server'

const Key = z.string().trim().min(10).max(40)
const Plan = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/)

/** Resgata uma key VLM-… para a conta (o banco confere o hash; key usada ou inventada = 'invalida'). */
export async function redeemKey(_: FormState, form: FormData): Promise<FormState> {
  await requireViewer('/painel/licencas')
  const parsed = Key.safeParse(field(form, 'key'))
  if (!parsed.success) return { error: 'key_invalida' }
  const supabase = await createServerSupabase()
  const { data, error } = await supabase.rpc('license_redeem', { p_key: parsed.data })
  if (error) return { error: 'falha' }
  if (data === 'banned') return { error: 'banido' }
  if (data === 'expired') return { error: 'key_vencida' }
  if (data === 'used_up') return { error: 'key_esgotada' }
  if (data === 'already') return { error: 'key_ja_resgatada' }
  if (data !== 'ok') return { error: 'key_invalida' }
  revalidatePath('/painel/licencas')
  return { info: 'resgatada' }
}

/** Pede uma licença; fica pendente até o admin aprovar. */
export async function requestLicense(_: FormState, form: FormData): Promise<FormState> {
  await requireViewer('/painel/licencas')
  const plan = Plan.safeParse(field(form, 'plan'))
  if (!plan.success) return { error: 'falha' }
  const supabase = await createServerSupabase()
  const { data, error } = await supabase.rpc('license_request', { p_product: plan.data, p_note: field(form, 'note').slice(0, 200) })
  if (error) return { error: 'falha' }
  if (data === 'limit') return { error: 'limite' }
  if (data === 'banned') return { error: 'banido' }
  revalidatePath('/painel/licencas')
  return { info: 'pedido' }
}
