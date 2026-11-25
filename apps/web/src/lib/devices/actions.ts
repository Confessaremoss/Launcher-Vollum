'use server'

import { DeviceIdInput, DeviceRenameInput } from '@vellum/contracts'
import { revalidatePath } from 'next/cache'
import { requireViewer } from '@/lib/auth/dal'
import { field, type FormState } from '@/lib/forms'
import { createServerSupabase } from '@/lib/supabase/server'

// O filtro por dono é redundante com o RLS de propósito: duas camadas.

export async function renameDevice(_: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer('/painel/dispositivos')
  const parsed = DeviceRenameInput.safeParse({ deviceId: field(form, 'deviceId'), name: field(form, 'name') })
  if (!parsed.success) return { error: 'invalido' }
  const supabase = await createServerSupabase()
  const { data, error } = await supabase
    .from('devices')
    .update({ name: parsed.data.name })
    .eq('id', parsed.data.deviceId)
    .eq('user_id', viewer.id)
    .is('revoked_at', null)
    .select('id')
  if (error || !data?.length) return { error: 'invalido' }
  revalidatePath('/painel/dispositivos')
  return { info: 'salvo' }
}

export async function revokeDevice(_: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer('/painel/dispositivos')
  const parsed = DeviceIdInput.safeParse({ deviceId: field(form, 'deviceId') })
  if (!parsed.success) return { error: 'invalido' }
  const supabase = await createServerSupabase()
  const { data, error } = await supabase
    .from('devices')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', parsed.data.deviceId)
    .eq('user_id', viewer.id)
    .is('revoked_at', null)
    .select('id')
  if (error || !data?.length) return { error: 'invalido' }
  revalidatePath('/painel/dispositivos')
  return { info: 'revogado' }
}
