export type FormState = { error?: string; info?: string }

export function captchaToken(form: FormData): string | undefined {
  const token = form.get('cf-turnstile-response')
  return typeof token === 'string' && token.length > 0 ? token : undefined
}

export function field(form: FormData, name: string): string {
  const v = form.get(name)
  return typeof v === 'string' ? v : ''
}
