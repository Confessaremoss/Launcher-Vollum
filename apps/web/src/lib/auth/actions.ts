'use server'

import { SignUpInput } from '@vellum/contracts'
import { captchaToken, field, type FormState } from '@/lib/forms'
import { env } from '@/lib/security/server-env'
import { createServerSupabase } from '@/lib/supabase/server'

/**
 * Cadastro (o login e a conta ficam no Launcher). Resposta idêntica exista ou não o e-mail (sem enumeração);
 * só erros que não revelam conta viram mensagem.
 */
export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const parsed = SignUpInput.safeParse({ email: field(form, 'email'), password: field(form, 'password') })
  if (!parsed.success) return { error: 'dados_invalidos' }
  const supabase = await createServerSupabase()
  const { error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: `${env.NEXT_PUBLIC_SITE_URL}/auth/confirm`, captchaToken: captchaToken(form) },
  })
  if (error?.code === 'weak_password') return { error: 'senha_fraca' }
  if (error?.code === 'captcha_failed') return { error: 'captcha' }
  // Limite de reenvio revelaria que o cadastro existe e está pendente: mesma resposta de sucesso.
  if (error?.code?.startsWith('over_email')) return { info: 'verifique_email' }
  if (error?.code?.startsWith('over_')) return { error: 'muitas_tentativas' }
  return { info: 'verifique_email' }
}
