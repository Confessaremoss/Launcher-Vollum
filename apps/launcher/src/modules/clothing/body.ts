// Corpo base do personagem (mp_m/mp_f_freemode_01) para o "No Personagem".
// Vem do catálogo local que o VELLUM Explorer indexa do GTA V do próprio usuário.
// Sem catálogo, o viewport usa um manequim simples e posiciona a peça pelo slot.
import { api } from '../../api'
import { queryCatalog } from '../asset-explorer/catalog'
import { diffusePng, modelGlb } from './texture'
import type { Gender, Slot } from './names'
import { autoArms, glbExtent } from './bodyMath'

export { autoArms, glbExtent }

export type BodyPart = { slot: Slot; glb: ArrayBuffer; png: Uint8Array | null; yUp: boolean }

/** Partes do corpo pelado: cabeça, tronco com braços e mãos (uppr), pernas e pés. */
export const BODY_SLOTS: Slot[] = ['head', 'uppr', 'lowr', 'feet']

/** Braços do personagem: qual drawable de uppr usar. */
export type { Arms } from './bodyMath'
import type { Arms } from './bodyMath'
export const ARMS_LABEL: Record<Arms, string> = { auto: 'Auto', full: 'Completo', short: 'Manga Curta', hands: 'Só Mãos' }
/** Drawables de uppr por estilo (o primeiro que existir no GTA do usuário). */
const ARMS_DRAWABLE: Record<Exclude<Arms, 'auto'>, number[]> = { full: [15, 0], short: [0, 15], hands: [4, 3, 14, 0] }

const cache = new Map<string, BodyPart | null>()

async function loadPart(gender: Gender, slot: Slot, drawables: number[]): Promise<BodyPart | null> {
  for (const d of drawables) {
    const key = `${gender}|${slot}|${d}`
    if (cache.has(key)) {
      const hit = cache.get(key)
      if (hit) return hit
      continue
    }
    const page = await queryCatalog(gender, null, `${slot}_${String(d).padStart(3, '0')}`, 0, 20).catch(() => null)
    const item = page?.items.find((i) => i.slot === slot && i.drawable === d && i.source === 'gta' && i.pack === gender) ?? page?.items.find((i) => i.slot === slot && i.drawable === d)
    let part: BodyPart | null = null
    if (item) {
      try {
        const ydd = await api.explorer.readFile(item.ydd.path)
        const ytd = item.ytds[0] ? await api.explorer.readFile(item.ytds[0].path) : undefined
        const { glb, yUp } = await modelGlb(ydd, ytd)
        part = { slot, glb, png: ytd ? await diffusePng(ytd) : null, yUp }
      } catch { part = null }
    }
    cache.set(key, part)
    if (part) return part
  }
  return null
}

/** Corpo completo do GTA (cabeça aos pés) com o estilo de braços pedido. null = sem catálogo. */
export async function loadBody(gender: Gender, arms: Exclude<Arms, 'auto'> = 'full'): Promise<BodyPart[] | null> {
  const parts: BodyPart[] = []
  for (const slot of BODY_SLOTS) {
    const part = await loadPart(gender, slot, slot === 'uppr' ? ARMS_DRAWABLE[arms] : [0])
    if (part) parts.push(part)
  }
  return parts.length ? parts : null
}

export function resetBodyCache() {
  cache.clear()
}

/** Braço completo do GTA (referência do alcance para o modo Auto). */
export async function fullArmsGlb(gender: Gender): Promise<ArrayBuffer | null> {
  return (await loadPart(gender, 'uppr', ARMS_DRAWABLE.full))?.glb ?? null
}

/** A peça cobre qual parte do corpo (essa parte some para não atravessar). */
export function coveredBody(slot: Slot): Slot | null {
  if (slot === 'lowr' || slot === 'feet' || slot === 'head' || slot === 'uppr') return slot
  return null
}

/** Onde a peça fica no corpo (altura do centro e altura da peça, em fração da altura do personagem). */
export const SLOT_ANCHOR: Record<string, { y: number; h: number }> = {
  head: { y: 0.93, h: 0.14 }, berd: { y: 0.91, h: 0.12 }, hair: { y: 0.95, h: 0.14 }, p_head: { y: 0.98, h: 0.1 },
  p_eyes: { y: 0.93, h: 0.04 }, p_ears: { y: 0.92, h: 0.04 }, teef: { y: 0.82, h: 0.08 },
  jbib: { y: 0.68, h: 0.36 }, accs: { y: 0.68, h: 0.32 }, task: { y: 0.69, h: 0.3 }, uppr: { y: 0.66, h: 0.38 }, decl: { y: 0.68, h: 0.3 },
  hand: { y: 0.48, h: 0.12 }, p_lwrist: { y: 0.5, h: 0.04 }, p_rwrist: { y: 0.5, h: 0.04 },
  lowr: { y: 0.3, h: 0.5 }, feet: { y: 0.03, h: 0.07 },
}
