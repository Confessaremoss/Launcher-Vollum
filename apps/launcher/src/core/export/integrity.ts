// Validador de integridade obrigatório: roda em toda exportação (api.saveExport) antes de gravar/cobrar.
// Bloqueia arquivo essencial faltando, arquivo vazio/corrompido, nome/caminho inválido e estrutura
// incompleta para o "ensure" no servidor. Avisos não bloqueiam.
import { unzip } from '../../animator/export/zip.ts'

export type ExportKind = 'cloth' | 'texture' | 'handling' | 'tattoo' | 'vehicle' | 'vehicle_pro' | 'weapon' | 'project' | 'raw'
export type Integrity = { errors: string[]; warnings: string[] }

/** Recursos binários do GTA (RSC7). */
const RESOURCE_EXT = /\.(ydr|ydd|yft|ytd|ymt|ybn|ycd)$/i
const TEXT_XML = /\.(meta|xml)$/i
const isZip = (b: Uint8Array) => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04
const isRsc7 = (b: Uint8Array) => b.length >= 16 && b[0] === 0x52 && b[1] === 0x53 && b[2] === 0x43 && b[3] === 0x37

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
const globRe = (g: string) => new RegExp(`^${g.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')}$`)

/** Valida o .zip de exportação. kind decide os arquivos essenciais. */
export function validateExport(fileName: string, bytes: Uint8Array, kind: ExportKind): Integrity {
  const errors: string[] = []
  const warnings: string[] = []
  if (!bytes.length) return { errors: ['o arquivo exportado está vazio'], warnings }
  if (!fileName || /[<>:"/\\|?*\x00-\x1f]/.test(fileName) || /[ .]$/.test(fileName) || fileName.length > 120) errors.push(`nome de arquivo inválido: "${fileName}"`)
  if (!fileName.toLowerCase().endsWith('.zip')) {
    if (RESOURCE_EXT.test(fileName) && !isRsc7(bytes)) errors.push(`${fileName}: não é um recurso RSC7 válido`)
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
  for (const mf of manifests) {
    const root = mf.slice(0, -'fxmanifest.lua'.length)
    const text = new TextDecoder().decode(entries.get(mf)!)
    if (!/fx_version\s+'[a-z]+'/.test(text) || !/game\s+'gta5'/.test(text)) errors.push(`${mf}: sem fx_version/game 'gta5'`)
    for (const ref of manifestRefs(text)) {
      const re = globRe(`${root}${ref}`)
      if (![...entries.keys()].some((p) => re.test(p))) errors.push(`${mf}: cita "${ref}", que não está no pacote`)
    }
    const stream = [...entries.keys()].filter((p) => p.startsWith(`${root}stream/`))
    const has = (re: RegExp) => stream.some((p) => re.test(p))
    if (kind === 'weapon') {
      if (!has(/\.ydr$/i)) errors.push('arma sem .ydr em stream/ (o jogo fecha ou a arma não existe)')
      if (!has(/\.ytd$/i)) warnings.push('arma sem .ytd em stream/: só funciona se as texturas estiverem embutidas no .ydr')
      for (const meta of ['meta/weapons.meta', 'meta/weaponarchetypes.meta', 'meta/weaponanimations.meta']) if (!entries.has(`${root}${meta}`)) errors.push(`falta ${meta}`)
      const anim = entries.get(`${root}meta/weaponanimations.meta`)
      if (anim && !/<WeaponSwapData ref="[^"]+"\s*\/>/.test(new TextDecoder().decode(anim))) errors.push('weaponanimations.meta sem WeaponSwapData (o jogo fecha ao puxar a arma)')
    }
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
    }
  }
  return { errors, warnings }
}
