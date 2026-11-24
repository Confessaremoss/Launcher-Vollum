#!/usr/bin/env node
// Gera apps/web/.env.local, tools/.env e supabase/functions/.env a partir de `supabase status -o json` (Supabase local).
// As chaves são achadas pelo formato (sb_publishable_/sb_secret_), qualquer que seja o nome no CLI.
// Uso (na raiz): node tools/local-env.mjs
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** @param {Record<string, unknown>} status */
export function pickLocalKeys(status) {
  const values = Object.values(status).filter((v) => typeof v === 'string')
  const publishable = values.find((v) => v.startsWith('sb_publishable_'))
  const secret = values.find((v) => v.startsWith('sb_secret_'))
  const url = Object.entries(status).find(([k, v]) => /api[_ ]?url/i.test(k) && typeof v === 'string')?.[1]
  if (!publishable || !secret) throw new Error('chaves sb_publishable_/sb_secret_ não encontradas: atualize o Supabase CLI')
  if (typeof url !== 'string') throw new Error('API URL não encontrada no supabase status')
  return { url, publishable, secret }
}

/** @param {{ url: string, publishable: string, secret: string }} k */
export function envFiles(k) {
  return {
    web: [
      '# Gerado por tools/local-env.mjs (Supabase local). Sem chave secreta aqui.',
      'NEXT_PUBLIC_SITE_URL=http://localhost:3000',
      `NEXT_PUBLIC_SUPABASE_URL=${k.url}`,
      `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${k.publishable}`,
      '',
    ].join('\n'),
    tools: ['# Gerado por tools/local-env.mjs. NUNCA commitar.', `SUPABASE_URL=${k.url}`, `SUPABASE_SECRET_KEY=${k.secret}`, ''].join('\n'),
    functions: [
      '# Gerado por tools/local-env.mjs (só local). NUNCA commitar.',
      `VELLUM_SECRET_KEY=${k.secret}`,
      `VELLUM_PUBLISHABLE_KEY=${k.publishable}`,
      `LAUNCHER_PENDING_KEY=${randomBytes(32).toString('base64')}`,
      `LAUNCHER_EMAIL_PEPPER=${randomBytes(16).toString('hex')}`,
      '',
    ].join('\n'),
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const raw = execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8', shell: process.platform === 'win32' })
  const files = envFiles(pickLocalKeys(JSON.parse(raw.slice(raw.indexOf('{')))))
  const root = new URL('..', import.meta.url)
  writeFileSync(new URL('apps/web/.env.local', root), files.web)
  writeFileSync(new URL('tools/.env', root), files.tools)
  writeFileSync(new URL('supabase/functions/.env', root), files.functions)
  console.log('✔ apps/web/.env.local, tools/.env e supabase/functions/.env gerados')
}
