// Leitor do fxmanifest.lua para mesclar resources. Só o subconjunto declarativo que os resources de
// arma/prop usam: `diretiva 'a' 'b'`, `diretiva { 'a', "b" }`, `diretiva('a')`, comentários -- e --[[ ]].
// Lua de verdade (variáveis, if, funções) é recusado: mesclar sem entender o arquivo quebraria o resource.

export type Directive = { key: string; args: string[]; line: number }

export class ManifestError extends Error {}

export function parseManifest(text: string): Directive[] {
  const src = text.replace(/^﻿/, '')
  const out: Directive[] = []
  let i = 0
  let line = 1
  const n = src.length
  const fail = (msg: string): never => { throw new ManifestError(`linha ${line}: ${msg}`) }
  const skip = () => {
    for (;;) {
      while (i < n && /\s/.test(src[i]!)) { if (src[i] === '\n') line++; i++ }
      if (src.startsWith('--[[', i) || src.startsWith('--[==[', i)) {
        const close = src.startsWith('--[==[', i) ? ']==]' : ']]'
        const end = src.indexOf(close, i + 4)
        if (end < 0) fail('comentário --[[ sem fechar')
        for (let k = i; k < end; k++) if (src[k] === '\n') line++
        i = end + close.length
        continue
      }
      if (src.startsWith('--', i)) { while (i < n && src[i] !== '\n') i++; continue }
      break
    }
  }
  const str = (): string => {
    const q = src[i]
    if (src.startsWith('[[', i)) {
      const end = src.indexOf(']]', i + 2)
      if (end < 0) fail('string [[ sem fechar')
      const v = src.slice(i + 2, end); i = end + 2; return v
    }
    if (q !== "'" && q !== '"') fail('esperava texto entre aspas')
    let v = ''
    i++
    while (i < n && src[i] !== q) {
      if (src[i] === '\n') fail('aspas sem fechar')
      if (src[i] === '\\' && i + 1 < n) { v += src[i + 1]; i += 2; continue }
      v += src[i]; i++
    }
    if (i >= n) fail('aspas sem fechar')
    i++
    return v
  }
  const isStr = () => src[i] === "'" || src[i] === '"' || src.startsWith('[[', i)
  while (true) {
    skip()
    if (i >= n) break
    const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i, i + 64))
    if (!m) fail(`trecho não suportado: ${JSON.stringify(src.slice(i, i + 20))}`)
    const key = m![0]
    if (/^(local|if|function|for|while|return|then|end|do)$/.test(key)) fail(`Lua com lógica ("${key}") não é suportado na mescla`)
    const at = line
    i += key.length
    skip()
    const args: string[] = []
    let paren = false
    if (src[i] === '(') { paren = true; i++; skip() }
    if (src[i] === '{') {
      i++
      for (;;) {
        skip()
        if (src[i] === '}') { i++; break }
        if (!isStr()) fail(`lista de ${key} com item que não é texto`)
        args.push(str())
        skip()
        if (src[i] === ',' || src[i] === ';') i++
      }
    } else {
      while (isStr()) {
        args.push(str())
        skip()
        if (paren && src[i] === ',') { i++; skip() }
      }
    }
    if (paren) { skip(); if (src[i] !== ')') fail(`${key}( sem fechar`); i++ }
    if (!args.length) fail(`${key} sem valor`)
    out.push({ key, args, line: at })
  }
  return out
}

/** Diretivas que levam caminho de arquivo do próprio resource (todos os argumentos, menos o tipo do data_file). */
export const PATH_DIRECTIVES = new Set([
  'file', 'files', 'client_script', 'client_scripts', 'server_script', 'server_scripts', 'shared_script', 'shared_scripts',
  'escrow_ignore', 'before_level_meta', 'after_level_meta', 'replace_level_meta', 'data_file',
])
/** Metadados (viram comentário com a origem no manifest final). */
export const META_DIRECTIVES = new Set(['author', 'version', 'description', 'name', 'repository', 'dmca_notice', 'copyright_owner', 'support_url', 'license'])
/** Globais: o manifest final define uma vez. */
export const GLOBAL_DIRECTIVES = new Set(['fx_version', 'game', 'games', 'lua54', 'this_is_a_map', 'dependency', 'dependencies'])

export const q = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
