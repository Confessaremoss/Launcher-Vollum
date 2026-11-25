'use server'

import { ChangePasswordInput, MfaCodeInput, MfaEnrollConfirmInput, safeRedirect, SignInInput, SignUpInput } from '@vellum/contracts'
import { revalidatePath } from 'next/cache'
import { getLocale } from 'next-intl/server'
import { redirect } from '@/i18n/navigation'
import { captchaToken, field, type FormState } from '@/lib/forms'
import { env } from '@/lib/security/server-env'
import { createServerSupabase } from '@/lib/supabase/server'
import { getAccess, requireViewer } from './dal'

async function go(href: string): Promise<never> {
  return redirect({ href, locale: await getLocale() })
}

/** Resposta idêntica exista ou não o e-mail (sem enumeração). Só erros que não revelam conta viram mensagem. */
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
  // Limite de reenvio de e-mail revelaria que o cadastro existe e está pendente: mesma resposta de sucesso.
  if (error?.code?.startsWith('over_email')) return { info: 'verifique_email' }
  if (error?.code?.startsWith('over_')) return { error: 'muitas_tentativas' }
  return { info: 'verifique_email' }
}

/** E-mail inexistente, senha errada e e-mail não confirmado dão a mesma mensagem. */
export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const parsed = SignInInput.safeParse({ email: field(form, 'email'), password: field(form, 'password') })
  if (!parsed.success) return { error: 'credenciais_invalidas' }
  const supabase = await createServerSupabase()
  const { data, error } = await supabase.auth.signInWithPassword({ ...parsed.data, options: { captchaToken: captchaToken(form) } })
  if (error || !data.user) {
    if (error?.code === 'captcha_failed') return { error: 'captcha' }
    if (error?.code?.startsWith('over_')) return { error: 'muitas_tentativas' }
    return { error: 'credenciais_invalidas' }
  }
  const next = safeRedirect(field(form, 'next'))
  // Fatores vêm da resposta do servidor ao login (não do cookie).
  if (data.user.factors?.some((f) => f.status === 'verified')) return go(`/mfa?next=${encodeURIComponent(next)}`)
  return go(next)
}

export async function signOut(): Promise<never> {
  const supabase = await createServerSupabase()
  await supabase.auth.signOut()
  return go('/')
}

/** Desafio MFA depois do login com senha (sessão aal1 → aal2). */
export async function verifyMfa(_: FormState, form: FormData): Promise<FormState> {
  const access = await getAccess()
  if (access.kind === 'anon') return go('/login')
  const parsed = MfaCodeInput.safeParse({ code: field(form, 'code') })
  if (!parsed.success) return { error: 'codigo_invalido' }
  const supabase = await createServerSupabase()
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors()
  const factor = factors?.totp.find((f) => f.status === 'verified')
  if (listError || !factor) return { error: 'codigo_invalido' }
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: parsed.data.code })
  if (error) return { error: 'codigo_invalido' }
  return go(safeRedirect(field(form, 'next')))
}

export type EnrollStart = { factorId: string; qr: string; secret: string } | { error: string }

/** Inicia a ativação do TOTP. Fatores pendentes antigos são descartados antes. */
export async function startMfaEnroll(): Promise<EnrollStart> {
  const viewer = await requireViewer('/painel/seguranca')
  if (viewer.mfaEnrolled) return { error: 'mfa_ja_ativo' }
  const supabase = await createServerSupabase()
  const { data: factors } = await supabase.auth.mfa.listFactors()
  for (const f of factors?.all ?? []) {
    if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id })
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'VELLUM' })
  if (error || !data) return { error: 'falha_mfa' }
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret }
}

export async function confirmMfaEnroll(_: FormState, form: FormData): Promise<FormState> {
  await requireViewer('/painel/seguranca')
  const parsed = MfaEnrollConfirmInput.safeParse({ factorId: field(form, 'factorId'), code: field(form, 'code') })
  if (!parsed.success) return { error: 'codigo_invalido' }
  const supabase = await createServerSupabase()
  const { error } = await supabase.auth.mfa.challengeAndVerify(parsed.data)
  if (error) return { error: 'codigo_invalido' }
  revalidatePath('/', 'layout')
  return { info: 'mfa_ativado' }
}

/** Troca a senha da conta logada (com MFA ativo, exige a sessão aal2 que requireViewer já garante). */
export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  await requireViewer('/painel/conta')
  if (field(form, 'password') !== field(form, 'confirm')) return { error: 'senhas_diferentes' }
  const parsed = ChangePasswordInput.safeParse({ password: field(form, 'password') })
  if (!parsed.success) return { error: 'senha_fraca' }
  const supabase = await createServerSupabase()
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })
  if (error?.code === 'weak_password') return { error: 'senha_fraca' }
  if (error?.code === 'same_password') return { error: 'mesma_senha' }
  if (error) return { error: 'falha' }
  return { info: 'senha_trocada' }
}
