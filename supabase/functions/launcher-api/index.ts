// VELLUM · API do Launcher (Supabase Edge Function).
// verify_jwt = false (config.toml): o Launcher não usa JWT do Supabase; cada requisição é assinada (ver @vellum/contracts/signing).
import { createClient } from '@supabase/supabase-js'
import { createLauncherApi } from '@vellum/launcher-api'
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
const publishableKey = key('SUPABASE_PUBLISHABLE_KEYS', 'VELLUM_PUBLISHABLE_KEY')
if (!secretKey.startsWith('sb_secret_') || !publishableKey.startsWith('sb_publishable_')) throw new Error('use as chaves novas (sb_secret_/sb_publishable_)')

const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })

const api = await createLauncherApi({
  auth: supabaseAuth(url, publishableKey, admin),
  store: supabaseStore(admin),
  pendingKeyBase64: Deno.env.get('LAUNCHER_PENDING_KEY') ?? '',
  emailPepper: Deno.env.get('LAUNCHER_EMAIL_PEPPER') ?? '',
})

Deno.serve(async (req) => {
  // O gateway entrega /launcher-api/v1/...; a API (e a assinatura) usam só /v1/...
  const u = new URL(req.url)
  const i = u.pathname.indexOf('/launcher-api')
  u.pathname = i >= 0 ? u.pathname.slice(i + '/launcher-api'.length) || '/' : u.pathname
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim() || 'desconhecido'
  return api(new Request(u, req), { ip })
})
