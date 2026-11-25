// VELLUM · API do Launcher (Supabase Edge Function).
// verify_jwt = false (config.toml): o Launcher não usa JWT do Supabase; cada requisição dele é assinada (ver @vellum/contracts/signing).
// As rotas /v1/connect/lookup e /v1/connect/approve são chamadas pelo site com o JWT da pessoa logada, validado aqui (getUser).
import { createClient } from '@supabase/supabase-js'
import { clientIp, createLauncherApi } from '@vellum/launcher-api'
import { supabaseAuth, supabaseStore } from './adapters.ts'

function key(jsonEnv: string, single: string): string {
  const fromJson = Deno.env.get(jsonEnv)
  if (fromJson) {
    const parsed = JSON.parse(fromJson) as Record<string, string>
    if (parsed.default) return parsed.default
  }
  const v = Deno.env.get(single)
  if (!v) throw new Error(`falta ${single}`)
  return v
}

const url = Deno.env.get('SUPABASE_URL')!
const secretKey = key('SUPABASE_SECRET_KEYS', 'VELLUM_SECRET_KEY')
if (!secretKey.startsWith('sb_secret_')) throw new Error('use a chave nova (sb_secret_)')
const siteUrl = Deno.env.get('VELLUM_SITE_URL')
if (!siteUrl) throw new Error('falta VELLUM_SITE_URL (endereço do site, para o link de aprovação)')

// Proxies confiáveis depois do cliente no x-forwarded-for (calibrar em staging; 0 = último valor).
const trustedHops = Number(Deno.env.get('LAUNCHER_TRUSTED_PROXY_HOPS') ?? '0')

const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })

const api = await createLauncherApi({
  auth: supabaseAuth(admin),
  store: supabaseStore(admin),
  siteUrl,
})

Deno.serve(async (req) => {
  // O gateway entrega /launcher-api/v1/...; a API (e a assinatura) usam só /v1/...
  const u = new URL(req.url)
  const i = u.pathname.indexOf('/launcher-api')
  u.pathname = i >= 0 ? u.pathname.slice(i + '/launcher-api'.length) || '/' : u.pathname
  return api(new Request(u, req), { ip: clientIp(req.headers, trustedHops) })
})
