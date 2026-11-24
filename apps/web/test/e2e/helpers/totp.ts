import { authenticator } from 'otplib'

let last = ''

/** Código TOTP novo: se o último já foi usado nesta janela de 30s, espera a próxima (o Supabase recusa reuso). */
export async function freshTotp(secret: string): Promise<string> {
  for (;;) {
    const code = authenticator.generate(secret)
    if (code !== last) {
      last = code
      return code
    }
    await new Promise((r) => setTimeout(r, 1000))
  }
}
