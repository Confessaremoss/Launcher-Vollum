// Veículo aberto no módulo Carros, compartilhado entre o Vehicle Editor e o Texture Studio.
import { api } from '../../api'
import { unzipAny } from '../../animator/export/zip'
import { ytdTextures, type TexInfo } from '../clothing/texture'
import { initialHandling, type HandlingState } from './handling'

export type VehiclePart = { name: string; bone: string; textures: string[]; tris: number }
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
      nodes?: Array<{ name?: string; mesh?: number; extras?: { bone?: string; textures?: string[] } }>
      meshes?: Array<{ primitives: Array<{ indices?: number }> }>
      accessors?: Array<{ count: number }>
    }
    return (json.nodes ?? []).filter((n) => n.mesh !== undefined).map((n) => {
      const idx = json.meshes?.[n.mesh!]?.primitives[0]?.indices
      return { name: n.name ?? `malha ${n.mesh}`, bone: n.extras?.bone ?? '', textures: n.extras?.textures ?? [], tris: idx !== undefined ? Math.floor((json.accessors?.[idx]?.count ?? 0) / 3) : 0 }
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
  onStep('preview')
  const glb = (await api.cw.model(yft.data, 'yft')).buffer as ArrayBuffer
  const parts = glbParts(glb)
  if (!parts.length) throw new Error('O .yft não tem malha legível no LOD principal.')
  const hi = yfts.find((f) => f !== yft && isHi(f.name)) ?? null
  const used = new Set([yft, hi, ytd].filter(Boolean).map((f) => f!.name.toLowerCase()))
  const extras: VehicleFile[] = []
  for (const f of all) {
    const n = f.name.toLowerCase()
    // vehshare*.ytd é do jogo (compartilhado por todos os carros): nunca vai no pacote.
    if ((ext(n) === 'yft' || ext(n) === 'ytd') && !/^vehshare/.test(n) && !used.has(n)) { used.add(n); extras.push(f) }
  }
  const v: Vehicle = { name, yft, hi, ytd, metas, extras, glb, parts, textures, size: all.reduce((s, f) => s + f.data.byteLength, 0) }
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
