'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod/v4'
import { requireViewer } from '@/lib/auth/dal'
import { field, type FormState } from '@/lib/forms'
import { createServerSupabase } from '@/lib/supabase/server'

// Toda ação do admin passa pelas RPCs admin_* do banco, que conferem de novo se quem chama é admin com 2FA (aal2).
// Aqui é só validação de formato; a autorização de verdade está no banco.

const Id = z.uuid()
const Plan = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/)
const Days = z.coerce.number().int().min(1).max(3650)

async function rpc(fn: string, args: Record<string, unknown>) {
  await requireViewer('/admin')
  const supabase = await createServerSupabase()
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(`admin: ${fn} falhou (${error.code ?? 'erro'})`)
  revalidatePath('/admin', 'layout')
  return data
}

/** Dias opcionais: vazio = vitalício. */
function optionalDays(form: FormData): number | null {
  const raw = field(form, 'days').trim()
  return raw === '' ? null : Days.parse(raw)
}

export async function createKeys(_: FormState & { keys?: string[] }, form: FormData): Promise<FormState & { keys?: string[] }> {
  try {
    const keys = (await rpc('admin_create_keys', {
      p_product: Plan.parse(field(form, 'plan')),
      p_days: optionalDays(form),
      p_count: z.coerce.number().int().min(1).max(50).parse(field(form, 'count') || '1'),
      p_note: field(form, 'note').slice(0, 200) || null,
      p_user: field(form, 'user') ? Id.parse(field(form, 'user')) : null,
    })) as string[]
    return { keys }
  } catch {
    return { error: 'falha' }
  }
}

export async function decideLicense(form: FormData) {
  const approve = field(form, 'decision') === 'approve'
  await rpc('admin_decide_license', { p_id: Id.parse(field(form, 'id')), p_approve: approve, p_days: approve ? optionalDays(form) : null })
}

export async function resetHwid(form: FormData) {
  await rpc('admin_reset_hwid', { p_id: Id.parse(field(form, 'id')) })
}

export async function updateLicense(form: FormData) {
  const add = field(form, 'addDays').trim()
  await rpc('admin_update_license', {
    p_id: Id.parse(field(form, 'id')),
    p_product: field(form, 'plan') ? Plan.parse(field(form, 'plan')) : null,
    p_add_days: add === '' ? null : z.coerce.number().int().min(-3650).max(3650).parse(add),
    p_lifetime: field(form, 'lifetime') === 'on',
  })
}

export async function revokeLicense(form: FormData) {
  await rpc('admin_revoke_license', { p_id: Id.parse(field(form, 'id')) })
}

export async function setBan(form: FormData) {
  await rpc('admin_set_ban', {
    p_user: Id.parse(field(form, 'user')),
    p_banned: field(form, 'banned') === 'true',
    p_reason: field(form, 'reason').slice(0, 200) || null,
  })
}

export async function revokeDeviceAdmin(form: FormData) {
  await rpc('admin_revoke_device', { p_device: Id.parse(field(form, 'device')) })
}
