// Validador de integridade obrigatório: roda em toda exportação (api.saveExport) antes de gravar/cobrar.
// Bloqueia arquivo essencial faltando, arquivo vazio/corrompido, nome/caminho inválido e estrutura
// incompleta para o "ensure" no servidor. Avisos não bloqueiam.
import { unzip } from '../../animator/export/zip.ts'

export type ExportKind = 'cloth' | 'texture' | 'handling' | 'tattoo' | 'vehicle' | 'vehicle_pro' | 'weapon' | 'weapon_pack' | 'plush_pack' | 'project' | 'raw'
export type Integrity = { errors: string[]; warnings: string[] }

/** Recursos binários do GTA (RSC7). */
const RESOURCE_EXT = /\.(ydr|ydd|yft|ytd|ymt|ybn|ycd)$/i
const TEXT_XML = /\.(meta|xml)$/i
const isZip = (b: Uint8Array) => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04
const isRsc7 = (b: Uint8Array) => b.length >= 16 && b[0] === 0x52 && b[1] === 0x53 && b[2] === 0x43 && b[3] === 0x37

/** Tamanho em memória de um recurso RSC7 a partir dos flags do cabeçalho (mesma conta do CodeWalker). */
export function rscFlagsSize(flags: number): number {
  const f = flags >>> 0
  const s = ((f >>> 27) & 0x1) + (((f >>> 26) & 0x1) << 1) + (((f >>> 25) & 0x1) << 2) + (((f >>> 24) & 0x1) << 3)
    + (((f >>> 17) & 0x7f) << 4) + (((f >>> 11) & 0x3f) << 5) + (((f >>> 7) & 0xf) << 6) + (((f >>> 5) & 0x3) << 7) + (((f >>> 4) & 0x1) << 8)
  return (0x200 << (f & 0xf)) * s
}
/** Memória virtual (sistema) e física (gráfica) do recurso, em bytes. */
export function rscMemory(b: Uint8Array): { virtual: number; physical: number } | null {
  if (!isRsc7(b)) return null
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  return { virtual: rscFlagsSize(v.getUint32(8, true)), physical: rscFlagsSize(v.getUint32(12, true)) }
}
/** Acima disso o FiveM avisa "Oversized assets" (texture loss). Acima do bloqueio, o pacote não sai. */
export const STREAM_WARN_MIB = 16
export const STREAM_BLOCK_MIB = 64
const MIB = 1024 * 1024
function sizeProblem(path: string, b: Uint8Array, errors: string[], warnings: string[]) {
  const m = rscMemory(b)
  if (!m) return
  const worst = Math.max(m.virtual, m.physical)
  const label = `${path}: ${(m.physical / MIB).toFixed(1)} MiB físicos / ${(m.virtual / MIB).toFixed(1)} MiB virtuais`
  if (worst > STREAM_BLOCK_MIB * MIB) errors.push(`${label}: acima de ${STREAM_BLOCK_MIB} MiB, o asset não carrega direito no FiveM (reduza as texturas)`)
  else if (worst > STREAM_WARN_MIB * MIB) warnings.push(`${label}: acima de ${STREAM_WARN_MIB} MiB, o FiveM avisa "oversized asset" e pode perder textura`)
}

/** Números de .meta: vazio, vírgula decimal, NaN ou Infinity em value/x/y/z quebram a leitura do jogo. */
export function metaNumberProblems(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(/<(\w+)\b([^>]*)\/?>/g)) {
    for (const a of m[2]!.matchAll(/\b(value|x|y|z|w)="([^"]*)"/g)) {
      const v = a[2]!.trim()
      if (a[1] === 'value' && /^(true|false)$/i.test(v)) continue
      if (a[1] === 'value' && v && !/[\d,]/.test(v) && !/^(nan|-?inf(inity)?)$/i.test(v)) continue // enum/texto
      if (!v || /^-?\d+,\d+$/.test(v) || /^(nan|-?inf(inity)?)$/i.test(v) || !Number.isFinite(Number(v))) out.push(`<${m[1]} ${a[1]}="${v}">`)
    }
    if (out.length >= 5) break
  }
  return out
}

const tags = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}>\\s*([^<]*?)\\s*</${tag}>`, 'gi'))].map((m) => m[1]!)
const base = (p: string) => p.split('/').pop()!.toLowerCase()

/** Caminho seguro dentro do zip: relativo, sem "..", sem barra invertida, sem caracteres que o FiveM/Windows recusam. */
export function pathProblem(path: string): string | null {
  if (!path || path.startsWith('/') || /^[a-z]:/i.test(path)) return 'caminho absoluto'
  if (path.includes('\\')) return 'barra invertida no caminho'
  const parts = path.split('/')
  if (parts.some((p) => p === '' || p === '.' || p === '..')) return 'caminho com pasta vazia, "." ou ".."'
  if (parts.some((p) => /[<>:"|?*\x00-\x1f]/.test(p) || /[ .]$/.test(p))) return 'nome com caractere inválido'
  if (path.length > 200) return 'caminho longo demais'
  return null
}

/** XML mínimo bem formado: começa com uma tag e fecha a raiz. */
export function xmlProblem(text: string): string | null {
  const body = text.replace(/^\uFEFF/, '').replace(/<\?xml[^>]*\?>/, '').replace(/<!--[\s\S]*?-->/g, '').trim()
  const m = /^<([A-Za-z_][\w.-]*)[\s>/]/.exec(body)
  if (!m) return 'não começa com uma tag XML'
  const root = m[1]!
  if (!new RegExp(`</${root}>\\s*$`).test(body) && !new RegExp(`^<${root}[^>]*/>\\s*$`).test(body)) return `a raiz <${root}> não fecha`
  const opens = (body.match(/<[A-Za-z_][^>]*[^/]>|<[A-Za-z_]>/g) ?? []).length
  const closes = (body.match(/<\/[A-Za-z_][^>]*>/g) ?? []).length
  if (opens !== closes) return `tags abertas (${opens}) e fechadas (${closes}) não batem`
  return null
}

/** Arquivos citados no fxmanifest (files {...} e data_file) com suporte a curinga simples. */
function manifestRefs(text: string): string[] {
  const refs: string[] = []
  for (const m of text.matchAll(/data_file\s+'[^']+'\s+'([^']+)'/g)) refs.push(m[1]!)
  const files = /files\s*\{([\s\S]*?)\}/.exec(text)
  if (files) for (const m of files[1]!.matchAll(/'([^']+)'/g)) refs.push(m[1]!)
  for (const m of text.matchAll(/(?:client|server|shared)_scripts?\s+'([^']+)'/g)) refs.push(m[1]!)
  return [...new Set(refs)]
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Glob do fxmanifest: `*` não cruza pasta, `**\/` cruza qualquer número de pastas. */
export const globRe = (g: string) => new RegExp(`^${g.split(/(\*\*\/|\*)/).map((s) => (s === '**/' ? '(?:.*/)?' : s === '*' ? '[^/]*' : esc(s))).join('')}$`)
/**
 * O caminho citado existe no pacote? Aceita glob, pasta (AUDIO_WAVEPACK aponta para a pasta) e o .dat do
 * áudio, que no disco é .dat54.rel / .dat151.rel.
 */
export function refExists(keys: readonly string[], full: string): boolean {
  const re = globRe(full)
  const dir = `${full.replace(/\/+$/, '')}/`
  const rel = new RegExp(`^${esc(full)}\\d+\\.rel$`, 'i')
  return keys.some((p) => re.test(p) || p.startsWith(dir) || rel.test(p))
}

/** Valida o .zip de exportação. kind decide os arquivos essenciais. */
export function validateExport(fileName: string, bytes: Uint8Array, kind: ExportKind): Integrity {
  const errors: string[] = []
  const warnings: string[] = []
  if (!bytes.length) return { errors: ['o arquivo exportado está vazio'], warnings }
  if (!fileName || /[<>:"/\\|?*\x00-\x1f]/.test(fileName) || /[ .]$/.test(fileName) || fileName.length > 120) errors.push(`nome de arquivo inválido: "${fileName}"`)
  if (!fileName.toLowerCase().endsWith('.zip')) {
    if (RESOURCE_EXT.test(fileName) && !isRsc7(bytes)) errors.push(`${fileName}: não é um recurso RSC7 válido`)
    if (RESOURCE_EXT.test(fileName)) sizeProblem(fileName, bytes, errors, warnings)
    return { errors, warnings }
  }
  if (!isZip(bytes)) return { errors: ['o .zip exportado está corrompido'], warnings }
  // Cópia de arquivo do usuário (Vault, Explorer: pode vir comprimido) e projeto: só confere que é um zip.
  if (kind === 'raw' || kind === 'project') return { errors, warnings }
  let entries: Map<string, Uint8Array>
  try { entries = unzip(bytes) } catch { return { errors: ['o .zip exportado não abre (corrompido)'], warnings } }
  if (!entries.size) return { errors: ['o .zip exportado não tem arquivos'], warnings }

  const lower = new Map<string, string>()
  for (const [path, data] of entries) {
    const bad = pathProblem(path)
    if (bad) errors.push(`${path}: ${bad}`)
    const key = path.toLowerCase()
    if (lower.has(key)) errors.push(`${path}: arquivo duplicado (${lower.get(key)})`)
    lower.set(key, path)
    if (!data.length) { errors.push(`${path}: arquivo vazio`); continue }
    if (RESOURCE_EXT.test(path) && !isRsc7(data)) errors.push(`${path}: corrompido (não é RSC7)`)
    if (RESOURCE_EXT.test(path)) sizeProblem(path, data, errors, warnings)
    if (/\.meta$/i.test(path)) {
      const bad = metaNumberProblems(new TextDecoder().decode(data))
      if (bad.length) errors.push(`${path}: número inválido ${bad.join(', ')} (use ponto decimal; sem NaN/Infinity/vazio)`)
    }
    if (TEXT_XML.test(path)) {
      const x = xmlProblem(new TextDecoder().decode(data))
      // Raiz que não abre/fecha = arquivo cortado (bloqueia). Contagem de tags só avisa (metas de terceiros variam).
      if (x && /bate/.test(x)) warnings.push(`${path}: ${x}`)
      else if (x) errors.push(`${path}: XML inválido (${x})`)
    }
  }
  if (kind === 'texture') return { errors, warnings }

  // Resource FiveM: um fxmanifest na raiz de cada pasta de resource, citando só arquivos que existem.
  // Zip sem arquivo do jogo e sem fxmanifest (ex.: .obj, prints) não é resource: só as checagens acima.
  const manifests = [...entries.keys()].filter((p) => /(^|\/)fxmanifest\.lua$/i.test(p))
  const gameFiles = [...entries.keys()].some((p) => RESOURCE_EXT.test(p) || /(^|\/)stream\//i.test(p))
  if (!manifests.length && !gameFiles) return { errors, warnings }
  if (!manifests.length) errors.push('falta o fxmanifest.lua (o "ensure" não carrega o resource)')
  for (const p of duplicateNames(entries)) errors.push(p)
  for (const mf of manifests) {
    const root = mf.slice(0, -'fxmanifest.lua'.length)
    const text = new TextDecoder().decode(entries.get(mf)!)
    if (!/fx_version\s+'[a-z]+'/.test(text) || !/game\s+'gta5'/.test(text)) errors.push(`${mf}: sem fx_version/game 'gta5'`)
    for (const p of manifestSyntax(text)) errors.push(`${mf}: ${p}`)
    for (const ref of manifestRefs(text)) {
      // Glob sem arquivo não quebra o resource (o FiveM só não acha nada): aviso. Caminho fixo faltando: erro.
      if (!refExists([...entries.keys()], `${root}${ref}`)) (ref.includes('*') ? warnings : errors).push(`${mf}: cita "${ref}", que não está no pacote`)
    }
    const stream = [...entries.keys()].filter((p) => p.startsWith(`${root}stream/`))
    const has = (re: RegExp) => stream.some((p) => re.test(p))
    if (kind === 'weapon') {
      if (!has(/\.ydr$/i)) errors.push('arma sem .ydr em stream/ (o jogo fecha ou a arma não existe)')
      if (!has(/\.ytd$/i)) warnings.push('arma sem .ytd em stream/: só funciona se as texturas estiverem embutidas no .ydr')
      for (const meta of ['meta/weapons.meta', 'meta/weaponarchetypes.meta', 'meta/weaponanimations.meta']) if (!entries.has(`${root}${meta}`)) errors.push(`falta ${meta}`)
      const anim = entries.get(`${root}meta/weaponanimations.meta`)
      if (anim && !/<WeaponSwapData ref="[^"]+"\s*\/>/.test(new TextDecoder().decode(anim))) errors.push('weaponanimations.meta sem WeaponSwapData (o jogo fecha ao puxar a arma)')
      weaponConsistency(root, text, entries, stream, errors, warnings)
    }
    if (kind === 'plush_pack') {
      const names = (re: RegExp) => new Set(stream.filter((p) => re.test(p)).map((p) => p.split('/').pop()!.toLowerCase().replace(/\.[^.]+$/, '')))
      const ydr = names(/\.ydr$/i)
      const ytyp = names(/\.ytyp$/i)
      if (!ytyp.size) errors.push('pack de pelúcias sem .ytyp em stream/')
      for (const n of ytyp) {
        if (!ydr.has(n)) errors.push(`stream/${n}.ytyp sem o ${n}.ydr`)
        if (!new RegExp(`data_file\\s+'DLC_ITYP_REQUEST'\\s+'stream/${n}\\.ytyp'`).test(text)) errors.push(`fxmanifest sem DLC_ITYP_REQUEST para stream/${n}.ytyp (o jogo não registra o modelo)`)
      }
      for (const n of ydr) if (!ytyp.has(n)) errors.push(`${n}.ydr sem .ytyp`)
    }
    if (kind === 'weapon_pack' && !weaponDefs(entries)) errors.push('pack de armas sem nenhum <Item type="CWeaponInfo">')
    if (kind === 'cloth') {
      if (!has(/\.ydd$/i)) errors.push('roupa sem .ydd em stream/')
      if (!has(/\.ytd$/i)) errors.push('roupa sem .ytd em stream/ (vai sem textura)')
      if (!has(/\.ymt$/i)) errors.push('roupa sem o .ymt da coleção (o FiveM não registra as peças)')
    }
    if (kind === 'tattoo') {
      if (!has(/\.ytd$/i)) errors.push('tatuagem sem .ytd em stream/')
      if (!/PED_OVERLAY_FILE/.test(text)) errors.push('fxmanifest sem PED_OVERLAY_FILE')
      // Cada overlay aponta para um .ytd (txdHash) com a textura de mesmo nome; sem ele a tatuagem não desenha.
      const overlay = /data_file\s+'PED_OVERLAY_FILE'\s+'([^']+)'/.exec(text)?.[1]
      const xmlBytes = overlay ? entries.get(`${root}${overlay}`) : undefined
      if (xmlBytes) {
        const x = new TextDecoder().decode(xmlBytes)
        if (!/<\/presets>\s*<nameHash>[^<]+<\/nameHash>/.test(x)) errors.push(`${overlay}: sem o <nameHash> da coleção (o jogo não acha a coleção)`)
        const ytds = new Set(stream.filter((p) => /\.ytd$/i.test(p)).map((p) => p.split('/').pop()!.toLowerCase()))
        for (const m of x.matchAll(/<txdHash>([^<]+)<\/txdHash>/g)) if (!ytds.has(`${m[1]!.trim().toLowerCase()}.ytd`)) errors.push(`overlay ${m[1]}: falta stream/${m[1]}.ytd`)
      }
    }
    if (kind === 'vehicle' || kind === 'vehicle_pro') {
      if (!has(/\.yft$/i)) errors.push('veículo sem .yft em stream/')
      // Spawn pelo nome: um vehicles.meta registrado tem que declarar um <modelName> com .yft no stream/.
      const metas = [...text.matchAll(/data_file\s+'VEHICLE_METADATA_FILE'\s+'([^']+)'/g)].map((m) => entries.get(`${root}${m[1]}`)).filter(Boolean) as Uint8Array[]
      const names = metas.flatMap((b) => [...new TextDecoder().decode(b).matchAll(/<modelName>\s*([^<\s]+)\s*<\/modelName>/gi)].map((m) => m[1]!.toLowerCase()))
      const yfts = stream.filter((p) => /\.yft$/i.test(p)).map((p) => p.split('/').pop()!.replace(/\.yft$/i, '').toLowerCase())
      if (metas.length && !names.some((n) => yfts.includes(n))) errors.push(`vehicles.meta declara ${names.join(', ') || 'nenhum modelo'}, mas não há .yft com esse nome em stream/ (o carro não spawna)`)
      vehicleConsistency(root, text, entries, stream, metas, errors, warnings)
    }
  }
  return { errors, warnings }
}

const DATA_FILE_OF: Record<string, string> = {
  'weapons.meta': 'WEAPONINFO_FILE',
  'weaponarchetypes.meta': 'WEAPON_METADATA_FILE',
  'weaponanimations.meta': 'WEAPON_ANIMATIONS_FILE',
  'weaponcomponents.meta': 'WEAPONCOMPONENTSINFO_FILE',
}

/** Arma: nome WEAPON_*, cada <Model> e <modelName> com .ydr no stream/, txdName com .ytd, data_file de cada meta. */
function weaponConsistency(root: string, manifest: string, entries: Map<string, Uint8Array>, stream: string[], errors: string[], warnings: string[]) {
  const dec = new TextDecoder()
  const ydrs = new Set(stream.filter((p) => /\.ydr$/i.test(p)).map((p) => base(p).replace(/\.ydr$/, '')))
  const ytds = new Set(stream.filter((p) => /\.ytd$/i.test(p)).map((p) => base(p).replace(/\.ytd$/, '')))
  for (const [file, kind] of Object.entries(DATA_FILE_OF)) {
    const path = `meta/${file}`
    if (entries.has(`${root}${path}`) && !new RegExp(`data_file\\s+'${kind}'\\s+'${path}'`).test(manifest)) errors.push(`fxmanifest sem data_file '${kind}' '${path}'`)
  }
  const weapons = entries.get(`${root}meta/weapons.meta`)
  if (weapons) {
    const x = dec.decode(weapons)
    const names = tags(x, 'Name').filter((n) => /^WEAPON_/i.test(n))
    if (!names.length) errors.push('weapons.meta sem <Name>WEAPON_...</Name>')
    for (const n of names) if (!/^WEAPON_[A-Z0-9_]{1,40}$/.test(n)) errors.push(`weapons.meta: nome "${n}" inválido (use WEAPON_ + A-Z, 0-9 e _)`)
    for (const m of tags(x, 'Model')) if (m && !ydrs.has(m.toLowerCase())) errors.push(`weapons.meta: <Model>${m}</Model> sem stream/${m}.ydr (a arma fica invisível ou o jogo fecha)`)
  }
  const arch = entries.get(`${root}meta/weaponarchetypes.meta`)
  if (arch) {
    const x = dec.decode(arch)
    for (const m of tags(x, 'modelName')) if (!ydrs.has(m.toLowerCase())) errors.push(`weaponarchetypes.meta: <modelName>${m}</modelName> sem stream/${m}.ydr`)
    for (const t of tags(x, 'txdName')) if (t && !ytds.has(t.toLowerCase())) warnings.push(`weaponarchetypes.meta: <txdName>${t}</txdName> sem stream/${t}.ytd (só funciona com textura embutida no .ydr)`)
  }
  const comps = entries.get(`${root}meta/weaponcomponents.meta`)
  if (comps) for (const m of tags(dec.decode(comps), 'Model')) if (m && !ydrs.has(m.toLowerCase())) errors.push(`weaponcomponents.meta: <Model>${m}</Model> sem stream/${m}.ydr`)
}

/** Carro: txdName com .ytd, handlingId com handlingName no pacote, gameName, _hi.yft. */
function vehicleConsistency(root: string, manifest: string, entries: Map<string, Uint8Array>, stream: string[], metas: Uint8Array[], errors: string[], warnings: string[]) {
  const dec = new TextDecoder()
  const yfts = new Set(stream.filter((p) => /\.yft$/i.test(p)).map((p) => base(p).replace(/\.yft$/, '')))
  const ytds = new Set(stream.filter((p) => /\.ytd$/i.test(p)).map((p) => base(p).replace(/\.ytd$/, '')))
  const handlingFiles = [...manifest.matchAll(/data_file\s+'HANDLING_FILE'\s+'([^']+)'/g)].map((m) => entries.get(`${root}${m[1]}`)).filter(Boolean) as Uint8Array[]
  const handlingNames = new Set(handlingFiles.flatMap((b) => tags(dec.decode(b), 'handlingName').map((n) => n.toLowerCase())))
  for (const meta of metas) {
    const x = dec.decode(meta)
    for (const item of x.match(/<Item>[\s\S]*?<\/Item>/g) ?? []) {
      const model = tags(item, 'modelName')[0]
      if (!model || !yfts.has(model.toLowerCase())) continue
      const txd = tags(item, 'txdName')[0]
      if (!txd) errors.push(`vehicles.meta (${model}): sem <txdName>`)
      else if (!ytds.has(txd.toLowerCase()) && !/^vehshare/i.test(txd)) errors.push(`vehicles.meta (${model}): <txdName>${txd}</txdName> sem stream/${txd}.ytd (carro sem textura ou não carrega)`)
      const hid = tags(item, 'handlingId')[0]
      if (!hid) errors.push(`vehicles.meta (${model}): sem <handlingId>`)
      else if (handlingFiles.length && !handlingNames.has(hid.toLowerCase())) errors.push(`vehicles.meta (${model}): <handlingId>${hid}</handlingId> não existe no handling.meta do pacote`)
      else if (!handlingFiles.length) warnings.push(`vehicles.meta (${model}): <handlingId>${hid}</handlingId> sem handling.meta no pacote (só funciona se for um handling do jogo)`)
      if (!tags(item, 'gameName')[0]) warnings.push(`vehicles.meta (${model}): <gameName> vazio (nome em branco no jogo)`)
      if (!yfts.has(`${model.toLowerCase()}_hi`)) warnings.push(`${model}: sem ${model}_hi.yft (o carro usa o modelo baixo de perto)`)
    }
  }
}

/**
 * Sintaxe do fxmanifest.lua sem rodar Lua: aspas e chaves fechadas, e cada linha fora de bloco é uma
 * diretiva conhecida (ou comentário). Erro aqui = o FiveM não carrega o resource.
 */
const DIRECTIVES = /^(fx_version|game|games|lua54|author|description|version|name|files|file|data_file|client_script|client_scripts|server_script|server_scripts|shared_script|shared_scripts|this_is_a_map|ui_page|loadscreen|dependency|dependencies|escrow_ignore|provide|export|exports|server_export|replace_level_meta|use_experimental_fxv2_oal|before_level_meta|after_level_meta|lua_debug|disable_lazy_natives|node_version)\b/
export function manifestSyntax(text: string): string[] {
  const out: string[] = []
  // Tira comentários e strings para contar chaves/parênteses só no código.
  const code = text.replace(/--\[\[[\s\S]*?\]\]/g, '').replace(/--[^\n]*/g, '')
  const bare = code.replace(/'[^'\n]*'|"[^"\n]*"/g, '""')
  if (/['"]/.test(bare.replace(/""/g, ''))) out.push('aspas sem fechar')
  const count = (c: string) => bare.split(c).length - 1
  if (count('{') !== count('}')) out.push(`chaves desbalanceadas ({ ${count('{')} × } ${count('}')})`)
  if (count('(') !== count(')')) out.push(`parênteses desbalanceados (( ${count('(')} × ) ${count(')')})`)
  let depth = 0
  for (const [i, raw] of bare.split('\n').entries()) {
    const line = raw.trim()
    if (line && depth === 0 && !DIRECTIVES.test(line) && !/^[{}(),]/.test(line)) out.push(`linha ${i + 1}: "${line.slice(0, 40)}" não é uma diretiva do fxmanifest`)
    depth += (raw.split('{').length - 1) - (raw.split('}').length - 1)
    if (out.length >= 4) break
  }
  return out
}

/**
 * Nomes que o jogo indexa por hash e não podem repetir dentro do pacote: arma (WEAPON_*),
 * componente (COMPONENT_*), modelo de veículo (<modelName>) e handling (<handlingName>).
 */
export function duplicateNames(entries: Map<string, Uint8Array>): string[] {
  const dec = new TextDecoder()
  const seen = new Map<string, string>()
  const out: string[] = []
  for (const [path, data] of entries) {
    if (!/\.meta$/i.test(path)) continue
    const x = dec.decode(data)
    const names = [
      // Só definições: o primeiro <Name> de cada <Item type="CWeaponInfo"> ou "CWeaponComponent…Info".
      // <Name> dentro de AttachPoints/Components é referência a um componente e não conta.
      ...[...x.matchAll(/<Item\s+type="CWeapon(?:Info|Component\w*Info)"\s*>\s*<Name>\s*([A-Z0-9_]+)\s*<\/Name>/gi)].map((m) => m[1]!),
      ...(/<CVehicleModelInfo__InitDataList/.test(x) ? [...x.matchAll(/<modelName>\s*([^<\s]+)\s*<\/modelName>/gi)].map((m) => `modelo ${m[1]}`) : []),
      ...[...x.matchAll(/<handlingName>\s*([^<\s]+)\s*<\/handlingName>/gi)].map((m) => `handling ${m[1]}`),
    ]
    const local = new Set<string>()
    for (const n of names) {
      const key = n.toLowerCase()
      if (local.has(key)) { out.push(`${path}: ${n} aparece duas vezes (mesmo hash no jogo)`); continue }
      local.add(key)
      const other = seen.get(key)
      if (other) out.push(`${n} está em ${other} e em ${path} (mesmo hash no jogo: um sobrescreve o outro)`)
      else seen.set(key, path)
    }
  }
  return out.slice(0, 8)
}

/** Quantas armas (CWeaponInfo) os .meta do pacote definem. */
export function weaponDefs(entries: Map<string, Uint8Array>): number {
  let n = 0
  const dec = new TextDecoder()
  for (const [p, d] of entries) if (/\.meta$/i.test(p)) n += (dec.decode(d).match(/<Item\s+type="CWeaponInfo"/g) ?? []).length
  return n
}

/** Textura para o FiveM: potência de 2 e até 2048 px (acima disso, mais memória e risco de "oversized"). */
export function textureSizeProblems(name: string, w: number, h: number): string[] {
  const out: string[] = []
  const pow2 = (n: number) => n > 0 && (n & (n - 1)) === 0
  if (!pow2(w) || !pow2(h)) out.push(`${name}: ${w}×${h} não é potência de 2 (mipmaps ruins, borrão de longe)`)
  if (w > 2048 || h > 2048) out.push(`${name}: ${w}×${h} acima de 2048 px (pesa no streaming; 2048 basta para quase tudo)`)
  return out
}
