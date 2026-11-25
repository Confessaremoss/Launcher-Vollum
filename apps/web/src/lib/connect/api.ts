import 'server-only'
import { createServerSupabase } from '@/lib/supabase/server'

export type ConnectLookup = { deviceName: string; tpm: boolean; requesterIp: string | null; createdAt: string }

type Result<T> = { ok: true; data: T } | { ok: false; error: 'codigo_invalido' | 'mfa_obrigatorio' | 'sessao_invalida' | 'falha' }

/**
 * Chama a API do Launcher em nome da pessoa logada no site. O cliente do Supabase manda o JWT da sessão;
 * a API valida esse JWT no Supabase Auth (getUser) e exige aal2 para quem tem MFA.
 */
async function call<T>(route: 'lookup' | 'approve', body: Record<string, unknown>): Promise<Result<T>> {
  const supabase = await createServerSupabase()
  const { data, error } = await supabase.functions.invoke(`launcher-api/v1/connect/${route}`, { body })
  if (!error) return { ok: true, data: data as T }
  const res = (error as { context?: Response }).context
  const code = res ? ((await res.json().catch(() => ({}))) as { error?: string }).error : undefined
  if (code === 'codigo_invalido' || code === 'mfa_obrigatorio' || code === 'sessao_invalida') return { ok: false, error: code }
  return { ok: false, error: 'falha' }
}

export const lookupConnect = (userCode: string) => call<ConnectLookup>('lookup', { userCode })
export const decideConnect = (userCode: string, approve: boolean) =>
  call<{ ok: true; approved: boolean; redirect?: string }>('approve', { userCode, approve })
