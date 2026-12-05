// Veículo aberto no módulo Carros, compartilhado entre o Vehicle Editor e o Texture Studio.
import { api } from '../../api'
import { unzipAny } from '../../animator/export/zip'
import { ytdTextures, ytdTexturesDetailed, type TexInfo } from '../clothing/texture'
import { initialHandling, type HandlingState } from './handling'
import { coverage, coverageText, mergeTextures, type TexList, type ViewTex } from './textureSources'

export type VehiclePart = {
  name: string; bone: string; textures: string[]; tris: number
  /** Parâmetro do shader → textura (DiffuseSampler, DiffuseSampler2 = livery no UV1...). */
  samplers?: Record<string, string>
  /** Balde de desenho do shader: opaque, alpha, decal ou cutout. */
  bucket?: string
}
export type VehicleFile = { name: string; data: Uint8Array }
export type Vehicle = {
  name: string
  yft: VehicleFile
  /** Versão de alta definição (nome_hi.yft / nome+hi.yft), se veio no pacote. */
  hi: VehicleFile | null
  ytd: VehicleFile | null
  metas: VehicleFile[]
  /** Os outros .yft/.ytd do pacote (mods, outros carros, +hi.ytd): vão para o stream/ sem alteração. */
  extras: VehicleFile[]
  glb: ArrayBuffer
  parts: VehiclePart[]
  textures: TexInfo[]
  /** Todas as texturas para o 3D (+hi.ytd, .ytd, outros .ytd, embutidas), com a origem. */
  view: ViewTex[]
  /** Diagnóstico do carregamento das texturas (o que leu, o que falhou, o que falta). */
  texLog: string[]
  /** Bytes de cada dicionário (para decodificar pelo leitor nativo quando o sidecar não gerou PNG). */
  texSources: Map<string, Uint8Array>
  /** Bytes totais dos arquivos do veículo. */
  size: number
}
export type LoadStep = 'yft' | 'ytd' | 'preview'

/** Edições do Vehicle Editor que vão para o pacote (remoções e blindagem por vidro). */
export type Edits = { marked: string[]; armor: Array<{ child: number; level: number; bone: string }> }

let current: Vehicle | null = null
/** Texturas trocadas pelo usuário (nome do slot → PNG). */
let replaced = new Map<string, Uint8Array>()
let edits: Edits = { marked: [], armor: [] }
let handling: HandlingState | null = null
const listeners = new Set<() => void>()
const emit = () => { for (const l of listeners) l() }

export const vehicleStore = {
  get: () => current,
  replaced: () => replaced,
  subscribe: (l: () => void) => { listeners.add(l); return () => listeners.delete(l) },
  edits: () => edits,
  handling: () => handling,
  set: (v: Vehicle | null) => { current = v; replaced = new Map(); edits = { marked: [], armor: [] }; handling = v ? initialHandling(v) : null; emit() },
  setEdits: (e: Edits) => { edits = e; emit() },
  setHandling: (h: HandlingState) => { handling = h; emit() },
  replace: (slot: string, png: Uint8Array) => { replaced = new Map(replaced).set(slot.toLowerCase(), png); emit() },
}

const base = (n: string) => n.split(/[\\/]/).pop() ?? n
const ext = (n: string) => n.toLowerCase().split('.').pop() ?? ''

/** Partes e texturas do shader de cada malha, lidas do JSON do glb (nomes e extras dos nós). */
export function glbParts(glb: ArrayBuffer): VehiclePart[] {
  try {
    const view = new DataView(glb)
    const len = view.getUint32(12, true)
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, len))) as {
      nodes?: Array<{ name?: string; mesh?: number; extras?: { bone?: string; textures?: string[]; samplers?: Record<string, string>; bucket?: string } }>
      meshes?: Array<{ primitives: Array<{ indices?: number }> }>
      accessors?: Array<{ count: number }>
    }
    return (json.nodes ?? []).filter((n) => n.mesh !== undefined).map((n) => {
      const idx = json.meshes?.[n.mesh!]?.primitives[0]?.indices
      return { name: n.name ?? `malha ${n.mesh}`, bone: n.extras?.bone ?? '', textures: n.extras?.textures ?? [], samplers: n.extras?.samplers, bucket: n.extras?.bucket, tris: idx !== undefined ? Math.floor((json.accessors?.[idx]?.count ?? 0) / 3) : 0 }
    })
  } catch {
    return []
  }
}

/** Arquivos soltos, pasta (todas as subpastas) ou .zip de addon → arquivos do veículo. */
async function expand(files: File[]): Promise<VehicleFile[]> {
  const out: VehicleFile[] = []
  for (const f of files) {
    if (!/\.(yft|ytd|meta|zip)$/i.test(f.name)) continue
    const data = new Uint8Array(await f.arrayBuffer())
    if (ext(f.name) === 'zip') {
      for (const [name, bytes] of await unzipAny(data)) out.push({ name: base(name), data: bytes })
    } else out.push({ name: f.name, data })
  }
  return out
}

/**
 * Carrega o veículo: escolhe o .yft principal (o base, não o _hi), o .ytd do mesmo nome e os .meta;
 * monta o glb pelo sidecar (CodeWalker) e lista as texturas.
 */
export async function loadVehicle(files: File[], onStep: (s: LoadStep) => void): Promise<Vehicle> {
  onStep('yft')
  const all = await expand(files)
  const yfts = all.filter((f) => ext(f.name) === 'yft')
  if (!yfts.length) throw new Error(`Nenhum .yft encontrado em ${all.length} arquivo(s). Envie o .yft do veículo, a pasta do resource ou o .zip do addon.`)
  // Modelo principal: nome.yft (o _hi / +hi é a versão de alta definição do mesmo carro).
  const isHi = (n: string) => /(_hi|\+hi)\.(yft|ytd)$/i.test(n)
  // Preferência: o .yft que o vehicles.meta declara (num pacote com mods, o primeiro .yft pode ser uma peça).
  const declared = new Set(all.filter((f) => ext(f.name) === 'meta').flatMap((f) => [...new TextDecoder().decode(f.data).matchAll(/<modelName>\s*([^<\s]+)\s*<\/modelName>/gi)].map((m) => m[1]!.toLowerCase())))
  const yft = yfts.find((f) => !isHi(f.name) && declared.has(f.name.replace(/\.yft$/i, '').toLowerCase())) ?? yfts.find((f) => !isHi(f.name)) ?? yfts[0]!
  const name = yft.name.replace(/(_hi|\+hi)?\.yft$/i, '')
  onStep('ytd')
  const ytds = all.filter((f) => ext(f.name) === 'ytd' && !/^vehshare/i.test(f.name))
  const ytd = ytds.find((f) => f.name.toLowerCase() === `${name.toLowerCase()}.ytd`)
    ?? ytds.find((f) => f.name.toLowerCase().startsWith(name.toLowerCase()) && !isHi(f.name))
    ?? ytds.find((f) => !isHi(f.name)) ?? ytds[0] ?? null
  const metas = all.filter((f) => ext(f.name) === 'meta')
  const textures = await ytdTextures(ytd?.data ?? yft.data).catch(() => [] as TexInfo[])
  // Todos os dicionários, na ordem de prioridade: +hi.ytd > .ytd do carro > outros .ytd > embutidas.
  const hiYtd = ytds.find((f) => f !== ytd && isHi(f.name) && f.name.toLowerCase().startsWith(name.toLowerCase()))
  const sources: Array<{ source: string; bytes: Uint8Array }> = [
    ...(hiYtd ? [{ source: hiYtd.name, bytes: hiYtd.data }] : []),
    ...(ytd ? [{ source: ytd.name, bytes: ytd.data }] : []),
    ...ytds.filter((f) => f !== ytd && f !== hiYtd).map((f) => ({ source: f.name, bytes: f.data })),
    { source: `${yft.name} (embutidas)`, bytes: yft.data },
  ]
  const lists: TexList[] = []
  for (const s of sources) {
    const embedded = s.source.endsWith('(embutidas)')
    const r = await ytdTexturesDetailed(s.bytes)
    // .yft sem textura embutida é normal; .ytd sem nada legível não: vira erro com o motivo.
    if (embedded && !r.list.length) lists.push({ source: s.source, list: [] })
    else if (!r.list.length) lists.push({ source: s.source, list: null, error: r.error ?? 'nenhuma textura legível no arquivo' })
    else lists.push({ source: s.source, list: r.list })
  }
  const merged = mergeTextures(lists)
  if (!ytd) merged.log.unshift('nenhum .ytd no que foi carregado: só as texturas embutidas no .yft (envie o .ytd do carro junto)')
  onStep('preview')
  const glb = (await api.cw.model(yft.data, 'yft')).buffer as ArrayBuffer
  const parts = glbParts(glb)
  if (!parts.length) throw new Error('O .yft não tem malha legível no LOD principal.')
  const cov = coverage(parts, merged.textures.map((t) => t.name))
  const texLog = [...merged.log, coverageText(cov)]
  for (const line of texLog) console.info(`[VELLUM][texturas] ${line}`)
  for (const [n, c] of cov.missing) console.warn(`[VELLUM][texturas] ${n}: pedida por ${c} malha(s) e não encontrada em nenhum dicionário`)
  const hi = yfts.find((f) => f !== yft && isHi(f.name)) ?? null
  const used = new Set([yft, hi, ytd].filter(Boolean).map((f) => f!.name.toLowerCase()))
  const extras: VehicleFile[] = []
  for (const f of all) {
    const n = f.name.toLowerCase()
    // vehshare*.ytd é do jogo (compartilhado por todos os carros): nunca vai no pacote.
    if ((ext(n) === 'yft' || ext(n) === 'ytd') && !/^vehshare/.test(n) && !used.has(n)) { used.add(n); extras.push(f) }
  }
  const texSources = new Map(sources.map((s) => [s.source, s.bytes]))
  const v: Vehicle = { name, yft, hi, ytd, metas, extras, glb, parts, textures, view: merged.textures, texLog, texSources, size: all.reduce((s, f) => s + f.data.byteLength, 0) }
  vehicleStore.set(v)
  return v
}

/** Peças especiais pelo nome do osso do GTA (com as variações comuns dos modelos addon). */
export const WHEEL = /^(wheel_[lr][fmr]\d*|wheelmesh_[lr][fmr]\d*|wheel_[lr]m\d*)$/i
export const GLASS = /^(window_[lr][fmr]\d*|windscreen(_[fr])?\d*|windshield(_r)?\d*|window_r\d*|window_f\d*)$/i
const GLASS_TEX = /(^|_)(glass|vehglass|window|windscreen|windshield|vehicle_genericglass)/i
const WHEEL_TEX = /(^|_)(wheel|tyre|tire|rim)s?(_|$)/i

/** Vidro: pelo osso ou, em modelos com tudo no chassis, pela textura/nome da malha. */
export const isGlassPart = (p: VehiclePart) => GLASS.test(p.bone) || GLASS_TEX.test(p.name.split('#')[1] ?? '') || p.textures.some((t) => GLASS_TEX.test(t))
/** Roda: pelo osso (wheel_lf...) ou pela textura do pneu/aro quando o osso é genérico. */
export const isWheelPart = (p: VehiclePart) => WHEEL.test(p.bone) || (!GLASS.test(p.bone) && p.textures.some((t) => WHEEL_TEX.test(t)) && /wheel|tyre|tire|rim/i.test(`${p.bone} ${p.name}`))

/**
 * PNG de uma textura do 3D: a trocada pelo usuário, o PNG do sidecar ou, se o sidecar não gerou,
 * o leitor nativo do Launcher. alpha = cópia com o alfa original (vidro, decal, recorte).
 */
export async function viewTexturePng(v: Vehicle, t: ViewTex, alpha = false): Promise<Uint8Array | null> {
  const replacedPng = replaced.get(t.name.toLowerCase())
  if (replacedPng) return replacedPng
  const file = alpha ? t.pngAlpha ?? t.png : t.png
  if (file) {
    try { return await api.explorer.readFile(file) } catch (e) { console.warn(`[VELLUM][texturas] ${t.name}: PNG do sidecar não abriu (${String(e)})`) }
  }
  const bytes = v.texSources.get(t.source)
  if (!bytes) return null
  try { return await api.explorer.ytdTexture(bytes, t.index, 'png') } catch (e) {
    console.warn(`[VELLUM][texturas] ${t.name} (${t.source}): leitor nativo também falhou (${String(e)})`)
    return null
  }
}
