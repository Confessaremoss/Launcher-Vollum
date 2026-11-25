import { z } from 'zod/v4'

const url = z.url()

const Schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NEXT_PUBLIC_SITE_URL: url,
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().startsWith('sb_publishable_'),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(1).optional(),
  /** Link do instalador do Launcher (release). Sem ele, a página de download mostra "em breve". */
  NEXT_PUBLIC_DOWNLOAD_URL: z.url().optional(),
})

export type Env = z.infer<typeof Schema>

/** Nomes que nunca podem existir no processo do site (D2: só as Edge Functions têm acesso privilegiado). */
const FORBIDDEN = ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'STRIPE_SECRET_KEY', 'TICKET_SIGNING_KEY']
const SECRET_SHAPES = [/^sb_secret_/, /^(sk|rk)_live_/, /^sk_test_/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/]

export function parseEnv(raw: Record<string, string | undefined>): Env {
  for (const name of FORBIDDEN) {
    if (raw[name] !== undefined) throw new Error(`${name} não pode existir no ambiente do site`)
  }
  for (const [name, value] of Object.entries(raw)) {
    if (name.startsWith('NEXT_PUBLIC_') && value && SECRET_SHAPES.some((re) => re.test(value))) {
      throw new Error(`${name} parece um segredo e seria publicado no bundle`)
    }
  }
  // Linha vazia no .env ("CHAVE=") conta como ausente.
  const present: Record<string, string | undefined> = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined && v !== ''))
  // Na Vercel, sem NEXT_PUBLIC_SITE_URL, usa o domínio de produção do projeto (variável de sistema da Vercel).
  if (!present.NEXT_PUBLIC_SITE_URL && present.VERCEL_PROJECT_PRODUCTION_URL) {
    present.NEXT_PUBLIC_SITE_URL = `https://${present.VERCEL_PROJECT_PRODUCTION_URL}`
  }
  const env = Schema.parse(present)
  // Build de produção rodando na própria máquina (next start em localhost) é tratado como local.
  const local = isLocalHost(env.NEXT_PUBLIC_SITE_URL)
  if (env.NODE_ENV === 'production' && !local) {
    // Staging (VELLUM_STAGE=staging) pode subir sem CAPTCHA; produção de verdade, não.
    if (!env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && present.VELLUM_STAGE !== 'staging') {
      throw new Error('NEXT_PUBLIC_TURNSTILE_SITE_KEY é obrigatório em produção')
    }
    for (const key of ['NEXT_PUBLIC_SITE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_DOWNLOAD_URL'] as const) {
      const v = env[key]
      if (v !== undefined && !v.startsWith('https://')) throw new Error(`${key} precisa ser https em produção`)
    }
  }
  return env
}

function isLocalHost(u: string): boolean {
  const host = new URL(u).hostname
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
}
