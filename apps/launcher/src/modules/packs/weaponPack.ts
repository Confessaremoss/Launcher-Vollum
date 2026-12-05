// Pack de armas (PRO): mescla 1 ou mais resources de arma (exportados pelo VELLUM ou de terceiros, ex.:
// omex-darkmatter) num resource só, sem sobrescrever nada em silêncio.
//
// Layout de saída (com 2+ resources; com 1, o layout original é mantido):
//   <pack>/fxmanifest.lua              manifest único, data_file na ordem que o jogo exige
//   <pack>/packs/<origem>/...          metas, dados, áudio e scripts de cada origem, sem colisão de caminho
//   <pack>/stream/<origem>/...         stream de cada origem (o FiveM usa só o nome do arquivo, não a pasta)
//   <pack>/VELLUM-PACK.txt                 armas, origens, avisos
//
// Bloqueia (erro) quando o jogo pegaria um e descartaria o outro: mesmo arquivo de stream com conteúdo
// diferente, mesma WEAPON_/COMPONENT_ definida duas vezes, mesmo wavepack de áudio, resource com Escrow.
// Arquivo de stream idêntico (mesmo conteúdo) entra uma vez só.
import { duplicateNames, globRe } from '../../core/export/integrity.ts'
import { GLOBAL_DIRECTIVES, ManifestError, META_DIRECTIVES, parseManifest, PATH_DIRECTIVES, q, type Directive } from './manifest.ts'

export type PackFile = { path: string; data: Uint8Array | string }
export type SourceResource = { name: string; files: Map<string, Uint8Array> }
export type WeaponPackResult = {
  files: PackFile[]
  weapons: string[]
  errors: string[]
  warnings: string[]
  deduped: string[]
}

export const PACK_NAME = /^[a-z0-9][a-z0-9_-]{1,40}$/

/** Ordem de carga dos metas de arma: componentes e arquétipos antes do WEAPONINFO (senão o jogo fecha). */
const WEAPON_ORDER = ['WEAPONCOMPONENTSINFO_FILE', 'WEAPON_METADATA_FILE', 'WEAPON_ANIMATIONS_FILE', 'PED_PERSONALITY_FILE', 'WEAPONINFO_FILE']
const TEXT_FILE = /\.(meta|xml|dat|lua|txt|json|ini|cfg)$/i
const dec = new TextDecoder()
const enc = new TextEncoder()

/** Acha os resources dentro de um zip/pasta: cada fxmanifest.lua é a raiz de um. */
export function findResources(label: string, entries: Map<string, Uint8Array>): SourceResource[] {
  const roots = [...entries.keys()]
    .filter((p) => /(^|\/)fxmanifest\.lua$/i.test(p))
    .map((p) => p.slice(0, p.length - 'fxmanifest.lua'.length))
    .sort((a, b) => b.length - a.length) // mais fundo primeiro: resource dentro de resource fica com o arquivo
  const out: SourceResource[] = []
  const taken = new Set<string>()
  for (const root of roots) {
    const files = new Map<string, Uint8Array>()
    for (const [p, d] of entries) {
      if (!p.startsWith(root) || taken.has(p) || p.endsWith('/')) continue
      files.set(p.slice(root.length), d)
      taken.add(p)
    }
    const name = root.replace(/\/$/, '').split('/').pop() || label.replace(/\.zip$/i, '')
    out.push({ name, files })
  }
  return out.reverse()
}

const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'origem'

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

function weaponNames(files: Map<string, Uint8Array>): string[] {
  const out: string[] = []
  for (const [p, d] of files) {
    if (!/\.meta$/i.test(p)) continue
    for (const m of dec.decode(d).matchAll(/<Item\s+type="CWeaponInfo"\s*>\s*<Name>\s*([A-Za-z0-9_]+)\s*<\/Name>/g)) out.push(m[1]!.toUpperCase())
  }
  return out
}

/** Mescla os resources. Não lança: problemas voltam em `errors` (e então `files` vem vazio). */
export function buildWeaponPack(packName: string, sources: SourceResource[]): WeaponPackResult {
  const errors: string[] = []
  const warnings: string[] = []
  const deduped: string[] = []
  const empty = (): WeaponPackResult => ({ files: [], weapons: [], errors, warnings, deduped })
  if (!PACK_NAME.test(packName)) errors.push('Nome do pack: letras minúsculas, números, _ e - (2 a 41).')
  if (!sources.length) errors.push('Adicione pelo menos um resource de arma (.zip ou pasta com fxmanifest.lua).')
  if (errors.length) return empty()

  const single = sources.length === 1
  const slugs = new Map<SourceResource, string>()
  const used = new Set<string>()
  for (const s of sources) {
    let slug = slugOf(s.name)
    for (let k = 2; used.has(slug); k++) slug = `${slugOf(s.name)}_${k}`
    used.add(slug)
    slugs.set(s, slug)
  }

  const out = new Map<string, Uint8Array>() // caminho final (dentro de <pack>/) → bytes
  const streamOwner = new Map<string, { src: string; path: string; data: Uint8Array }>() // nome do asset → dono
  const wavepacks = new Map<string, string>()
  const files: string[] = []
  const dataFiles: Array<{ type: string; path: string }> = []
  const levelMeta: Array<{ key: string; path: string }> = []
  const scripts: Record<'client' | 'server' | 'shared', string[]> = { client: [], server: [], shared: [] }
  const escrowIgnore: string[] = []
  const deps = new Set<string>()
  const origins: string[] = []
  let lua54 = false
  let map = false
  const weapons: string[] = []

  for (const s of sources) {
    const slug = slugs.get(s)!
    const label = s.name
    const mapPath = (rel: string) => {
      const r = rel.replace(/^\.?\//, '')
      if (single) return r
      return /^stream\//i.test(r) ? `stream/${slug}/${r.slice('stream/'.length)}` : `packs/${slug}/${r}`
    }
    const mfKey = [...s.files.keys()].find((p) => p.toLowerCase() === 'fxmanifest.lua')
    if (!mfKey) { errors.push(`${label}: sem fxmanifest.lua na raiz`); continue }
    if ([...s.files.keys()].some((p) => /\.fxap$/i.test(p))) {
      errors.push(`${label}: protegido pelo Cfx Escrow (.fxap). Resource com Escrow não pode ser mesclado: a licença é presa ao nome do resource original.`)
      continue
    }
    let dirs: Directive[]
    try { dirs = parseManifest(dec.decode(s.files.get(mfKey)!)) } catch (e) {
      errors.push(`${label}/fxmanifest.lua: ${e instanceof ManifestError ? e.message : 'não deu para ler'}`)
      continue
    }
    const meta: string[] = []
    for (const d of dirs) {
      const k = d.key
      if (META_DIRECTIVES.has(k)) { meta.push(`${k} ${d.args.map(q).join(' ')}`); continue }
      if (GLOBAL_DIRECTIVES.has(k)) {
        if (k === 'lua54' && d.args[0] === 'yes') lua54 = true
        if (k === 'this_is_a_map' && d.args[0] === 'yes') map = true
        if (k === 'dependency' || k === 'dependencies') d.args.forEach((x) => deps.add(x))
        if ((k === 'game' || k === 'games') && !d.args.includes('gta5')) errors.push(`${label}: resource não é de GTA V (${d.args.join(', ')})`)
        continue
      }
      if (!PATH_DIRECTIVES.has(k)) { errors.push(`${label}/fxmanifest.lua linha ${d.line}: diretiva "${k}" não é suportada no pack de armas`); continue }
      if (k === 'data_file') {
        if (d.args.length !== 2) { errors.push(`${label}/fxmanifest.lua linha ${d.line}: data_file precisa de tipo e caminho`); continue }
        const [type, path] = d.args as [string, string]
        if (type === 'AUDIO_WAVEPACK') {
          const wp = path.replace(/\/+$/, '').split('/').pop()!.toLowerCase()
          const other = wavepacks.get(wp)
          if (other && other !== label) errors.push(`Áudio: "${label}" e "${other}" registram o mesmo wavepack "${wp}". O jogo carrega só um e o outro fica mudo; renomeie a pasta e o .dat54 de um deles no editor de áudio.`)
          wavepacks.set(wp, label)
        }
        dataFiles.push({ type, path: mapPath(path) })
        continue
      }
      for (const a of d.args) {
        const p = mapPath(a)
        if (k === 'file' || k === 'files') files.push(p)
        else if (k.startsWith('client_script')) scripts.client.push(p)
        else if (k.startsWith('server_script')) scripts.server.push(p)
        else if (k.startsWith('shared_script')) scripts.shared.push(p)
        else if (k === 'escrow_ignore') escrowIgnore.push(p)
        else levelMeta.push({ key: k, path: p })
      }
    }
    origins.push(`-- ${label}${meta.length ? `: ${meta.join('; ')}` : ''}`)

    for (const [rel, data] of s.files) {
      if (rel === mfKey) continue
      let bytes = data
      const target = mapPath(rel)
      if (/^stream\//i.test(rel)) {
        const asset = rel.split('/').pop()!.toLowerCase()
        const prev = streamOwner.get(asset)
        if (prev) {
          if (sameBytes(prev.data, data)) { deduped.push(`${asset} (${label} = ${prev.src})`); continue }
          errors.push(`stream: "${asset}" existe em ${prev.src} e em ${label} com conteúdo diferente. O FiveM carrega só um; renomeie em um dos resources (e as referências no .ytyp/.meta).`)
          continue
        }
        streamOwner.set(asset, { src: label, path: target, data })
      } else if (TEXT_FILE.test(rel)) {
        let text = dec.decode(data)
        // resources:/<nome antigo>/caminho → resources:/<pack>/<caminho novo>. Nome antigo pode nem ser o da pasta.
        let changed = false
        text = text.replace(/resources:\/([^/\s<>"']+)\/([^\s<>"']+)/g, (_all, old: string, path: string) => {
          changed = true
          const mapped = mapPath(path)
          if (![...s.files.keys()].some((p) => p.toLowerCase() === path.toLowerCase())) warnings.push(`${label}/${rel}: aponta para resources:/${old}/${path}, que não existe no resource.`)
          else if (old !== s.name) warnings.push(`${label}/${rel}: caminho fixo "resources:/${old}/" (nome diferente da pasta "${s.name}") corrigido para "${packName}".`)
          return `resources:/${packName}/${mapped}`
        })
        if (/\.lua$/i.test(rel) && /LoadResourceFile\s*\(/.test(text) && !single) warnings.push(`${label}/${rel}: usa LoadResourceFile; caminhos dentro do script não são ajustados (agora ficam em ${mapPath('')}).`)
        if (/\.lua$/i.test(rel) && /['"]@[A-Za-z0-9_-]+\//.test(text)) warnings.push(`${label}/${rel}: referência a outro resource (@nome/...), confira se ele continua existindo.`)
        if (changed) bytes = enc.encode(text)
      }
      if (out.has(target)) { errors.push(`caminho repetido no pack: ${target}`); continue }
      out.set(target, bytes)
    }
    weapons.push(...weaponNames(s.files))
  }

  // Mesma arma ou componente definido em dois metas: um sobrescreve o outro no jogo.
  for (const p of duplicateNames(new Map([...out].filter(([p]) => /\.meta$/i.test(p))))) errors.push(p)
  if (!weapons.length) warnings.push('Nenhum <Item type="CWeaponInfo"> encontrado: o pack não define arma nova.')
  if (errors.length) return { ...empty(), weapons }

  // Arquivo citado em data_file/level meta que nenhum files{} cobre: entra em files{} para o cliente baixar.
  // Pasta (AUDIO_WAVEPACK), .dat de áudio e globs ficam como a origem declarou.
  const covered = (p: string) => files.some((f) => f === p || globRe(f).test(p))
  for (const d of dataFiles) if (out.has(d.path) && !/^stream\//i.test(d.path) && !covered(d.path)) files.push(d.path)
  for (const l of levelMeta) { const p = /\.meta$/i.test(l.path) ? l.path : `${l.path}.meta`; if (out.has(p) && !covered(p)) files.push(p) }

  const rank = (t: string) => { const i = WEAPON_ORDER.indexOf(t); return i < 0 ? -1 : i }
  const ordered = dataFiles.map((d, i) => ({ ...d, i })).sort((a, b) => rank(a.type) - rank(b.type) || a.i - b.i)
  const list = (key: string, xs: string[]) => (xs.length ? `${key} {\n${[...new Set(xs)].map((x) => `  ${q(x)},`).join('\n')}\n}\n\n` : '')
  const manifest = [
    `-- Pack de armas gerado pelo VELLUM: ${sources.length} resource(s), ${weapons.length} arma(s).`,
    '-- Origem e créditos (mantidos como vieram de cada resource):',
    ...origins,
    '',
    "fx_version 'cerulean'",
    "game 'gta5'",
    ...(lua54 ? ["lua54 'yes'"] : []),
    ...(map ? ["this_is_a_map 'yes'"] : []),
    '',
    list('files', files).trimEnd(),
    '',
    ...levelMeta.map((l) => `${l.key} ${q(l.path)}`),
    ...(levelMeta.length ? [''] : []),
    ...ordered.map((d) => `data_file ${q(d.type)} ${q(d.path)}`),
    '',
    list('client_scripts', scripts.client).trimEnd(),
    list('server_scripts', scripts.server).trimEnd(),
    list('shared_scripts', scripts.shared).trimEnd(),
    list('escrow_ignore', escrowIgnore).trimEnd(),
    deps.size ? list('dependencies', [...deps]).trimEnd() : '',
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim() + '\n'

  const readme = [
    `${packName}: pack de armas gerado pelo VELLUM`,
    '',
    'Instalação: coloque a pasta em resources/ e adicione no server.cfg:',
    `  ensure ${packName}`,
    'Tire do server.cfg os resources originais que foram mesclados aqui (senão as armas carregam duas vezes).',
    '',
    `Armas (${weapons.length}):`,
    ...weapons.map((w) => `  ${w}`),
    '',
    'Origens:',
    ...sources.map((s) => `  ${s.name}${single ? '' : ` → packs/${slugs.get(s)}/ e stream/${slugs.get(s)}/`}`),
    ...(deduped.length ? ['', 'Arquivos iguais em mais de uma origem (entraram uma vez só):', ...deduped.map((d) => `  ${d}`)] : []),
    ...(warnings.length ? ['', 'Avisos:', ...warnings.map((w) => `  - ${w}`)] : []),
    '',
    'Confira no jogo: troca de arma, recarga, mira, som do tiro e efeitos (PTFX) de cada arma.',
  ].join('\n')

  const final: PackFile[] = [
    { path: `${packName}/fxmanifest.lua`, data: manifest },
    ...[...out].sort(([a], [b]) => a.localeCompare(b)).map(([p, d]) => ({ path: `${packName}/${p}`, data: d })),
    { path: `${packName}/VELLUM-PACK.txt`, data: readme },
  ]
  return { files: final, weapons, errors, warnings, deduped }
}
