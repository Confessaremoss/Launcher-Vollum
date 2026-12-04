// VELLUM · bot do Discord (endpoint de Interactions; sem processo ligado 24h).
// /key → gera 1 key grátis por conta do Discord, para sempre (o banco garante). Resposta só para quem pediu.
// Segurança: assinatura Ed25519 do Discord conferida em toda requisição (fail-closed: sem chave
// pública configurada ou assinatura inválida = 401); janela de 5 min contra replay; conta do Discord
// com menos de 7 dias é recusada; opcionalmente só aceita o servidor DISCORD_GUILD_ID.
import { createClient } from 'npm:@supabase/supabase-js@^2.58.0'

const PUBLIC_KEY = Deno.env.get('DISCORD_PUBLIC_KEY') ?? ''
const GUILD = Deno.env.get('DISCORD_GUILD_ID') ?? ''
const MIN_ACCOUNT_AGE_DAYS = Number(Deno.env.get('DISCORD_MIN_ACCOUNT_AGE_DAYS') ?? '7')
const DOWNLOAD_URL = Deno.env.get('VELLUM_SITE_URL') ? `${Deno.env.get('VELLUM_SITE_URL')}/download` : ''

function secretKey(): string {
  const json = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (json) { const p = JSON.parse(json) as Record<string, string>; if (p.default) return p.default }
  const v = Deno.env.get('VELLUM_SECRET_KEY')
  if (!v) throw new Error('falta VELLUM_SECRET_KEY')
  return v
}

const hex = (h: string) => new Uint8Array((h.match(/../g) ?? []).map((b) => parseInt(b, 16)))

let key: CryptoKey | null = null
async function verify(req: Request, body: string): Promise<boolean> {
  const sig = req.headers.get('x-signature-ed25519') ?? ''
  const ts = req.headers.get('x-signature-timestamp') ?? ''
  if (!/^[0-9a-f]{64}$/i.test(PUBLIC_KEY) || !/^[0-9a-f]{128}$/i.test(sig) || !/^\d{1,12}$/.test(ts)) return false
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false
  key ??= await crypto.subtle.importKey('raw', hex(PUBLIC_KEY), { name: 'Ed25519' }, false, ['verify'])
  return crypto.subtle.verify('Ed25519', key, hex(sig), new TextEncoder().encode(ts + body))
}

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
const reply = (content: string) => json({ type: 4, data: { content, flags: 64 } }) // 64 = só quem pediu vê

/** Data de criação da conta pelo snowflake do Discord. */
const accountCreated = (id: string) => Number((BigInt(id) >> 22n) + 1420070400000n)

type Interaction = { type: number; guild_id?: string; data?: { name?: string }; member?: { user?: { id: string } }; user?: { id: string } }

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'nao_encontrado' }, 404)
  const body = await req.text()
  if (body.length > 20_000 || !(await verify(req, body))) return json({ error: 'assinatura_invalida' }, 401)
  let i: Interaction
  try { i = JSON.parse(body) as Interaction } catch { return json({ error: 'requisicao_invalida' }, 400) }
  if (i.type === 1) return json({ type: 1 }) // PING do Discord
  if (i.type !== 2 || i.data?.name !== 'key') return reply('Comando desconhecido.')
  if (GUILD && i.guild_id !== GUILD) return reply('Use este comando no servidor oficial do VELLUM.')
  const id = i.member?.user?.id ?? i.user?.id ?? ''
  if (!/^[0-9]{17,20}$/.test(id)) return reply('Não foi possível identificar sua conta.')
  if (Date.now() - accountCreated(id) < MIN_ACCOUNT_AGE_DAYS * 86_400_000) {
    return reply(`Sua conta do Discord precisa ter pelo menos ${MIN_ACCOUNT_AGE_DAYS} dias para pegar a key grátis.`)
  }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await db.rpc('discord_issue_free_key', { p_discord_id: id })
  if (error) { console.error('discord_issue_free_key', error.code); return reply('Erro ao gerar a key. Tente de novo mais tarde.') }
  const r = data as { status: string; key?: string; created_at?: string }
  if (r.status === 'ok' && r.key) {
    return reply([
      `Sua key grátis: \`${r.key}\``,
      'Ela só aparece agora: copie e guarde.',
      'Abra o Launcher VELLUM, aba **Registrar**, e use **seu e-mail + esta key** (não precisa de senha). Depois é só **Entrar** com os mesmos dois. Ela libera 100 tokens a cada 30 dias.',
      '⚠️ Na primeira entrada a key fica presa àquele PC para sempre (não dá para desvincular). Uma key grátis por PC e por conta.',
      DOWNLOAD_URL ? `Download: ${DOWNLOAD_URL}` : '',
    ].filter(Boolean).join('\n'))
  }
  if (r.status === 'exists') return reply(`Você já pegou sua key grátis em ${new Date(r.created_at ?? '').toLocaleDateString('pt-BR')}. É uma por conta do Discord.`)
  if (r.status === 'rate_limited') return reply('Muita gente pegando key agora. Tente de novo em alguns minutos.')
  return reply('Não foi possível gerar a key.')
})
