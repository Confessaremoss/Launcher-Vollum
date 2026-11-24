#!/usr/bin/env node
// Varre artefatos publicados (bundle do site, binários do Launcher) atrás de coisas que nunca podem vazar.
// Uso: node tools/scan-build.mjs <dir> [<dir>...]  → sai com 1 se encontrar algo.
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/** @typedef {'sb_secret'|'stripe_live'|'private_key'|'jwt'|'source_map'|'premium_marker'} Rule */
/** @typedef {{ file: string, rule: Rule }} Finding */

/** @type {Array<[Rule, RegExp]>} */
const CONTENT_RULES = [
  ['sb_secret', /sb_secret_[A-Za-z0-9_-]{10,}/],
  ['stripe_live', /\b(?:sk|rk)_live_[A-Za-z0-9]{10,}/],
  ['private_key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['jwt', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['premium_marker', /VELLUM_PREMIUM_TEMPLATE/],
]
const MAX_BYTES = 32 * 1024 * 1024

/** @param {string} dir @returns {AsyncGenerator<string>} */
async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(full)
    else if (entry.isFile()) yield full
  }
}

/** @param {string} dir @returns {Promise<Finding[]>} */
export async function scanDir(dir) {
  if (!(await stat(dir)).isDirectory()) throw new Error(`não é diretório: ${dir}`)
  /** @type {Finding[]} */
  const findings = []
  for await (const file of walk(dir)) {
    const rel = relative(dir, file)
    if (file.endsWith('.map')) findings.push({ file: rel, rule: 'source_map' })
    if ((await stat(file)).size > MAX_BYTES) continue
    const text = (await readFile(file)).toString('latin1')
    for (const [rule, re] of CONTENT_RULES) if (re.test(text)) findings.push({ file: rel, rule })
  }
  return findings
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dirs = process.argv.slice(2)
  if (dirs.length === 0) {
    console.error('uso: scan-build.mjs <dir> [<dir>...]')
    process.exit(2)
  }
  let total = 0
  for (const dir of dirs) {
    for (const f of await scanDir(dir)) {
      total++
      console.error(`✖ ${f.rule}: ${join(dir, f.file)}`)
    }
  }
  if (total > 0) {
    console.error(`${total} achado(s). O build não pode ser publicado.`)
    process.exit(1)
  }
  console.log(`✔ nada sensível em: ${dirs.join(', ')}`)
}
