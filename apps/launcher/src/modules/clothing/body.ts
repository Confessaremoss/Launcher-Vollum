// Corpo base do personagem (mp_m/mp_f_freemode_01) para o "No Personagem".
// Vem do catálogo local que o VELLUM Explorer indexa do GTA V do próprio usuário.
// Sem catálogo, o viewport usa um manequim simples e posiciona a peça pelo slot.
import { api } from '../../api'
import { queryCatalog } from '../asset-explorer/catalog'
import { diffusePng } from './texture'
import type { Gender, Slot } from './names'

export type BodyPart = { slot: Slot; glb: ArrayBuffer; png: Uint8Array | null }

/** Partes do corpo pelado que formam o manequim. */
export const BODY_SLOTS: Slot[] = ['head', 'uppr', 'lowr', 'hand', 'feet']

const cache = new Map<Gender, BodyPart[] | null>()

export async function loadBody(gender: Gender): Promise<BodyPart[] | null> {
  if (cache.has(gender)) return cache.get(gender) ?? null
  const parts: BodyPart[] = []
  for (const slot of BODY_SLOTS) {
    const page = await queryCatalog(gender, null, `${slot}_000`, 0, 20).catch(() => null)
    const item = page?.items.find((i) => i.slot === slot && i.drawable === 0 && i.source === 'gta' && i.pack === gender) ?? page?.items.find((i) => i.slot === slot && i.drawable === 0)
    if (!item) continue
    try {
      const ydd = await api.explorer.readFile(item.ydd.path)
      const ytd = item.ytds[0] ? await api.explorer.readFile(item.ytds[0].path) : undefined
      const glb = await api.ydrToGlb(ydd, ytd)
      const png = ytd ? await diffusePng(ytd) : null
      parts.push({ slot, glb: glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer, png })
    } catch { /* parte do corpo que não abriu: segue sem ela */ }
  }
  const result = parts.length ? parts : null
  cache.set(gender, result)
  return result
}

export function resetBodyCache() {
  cache.clear()
}

/** A peça cobre qual parte do corpo (essa parte some para não atravessar). */
export function coveredBody(slot: Slot): Slot | null {
  if (slot === 'lowr' || slot === 'feet' || slot === 'head' || slot === 'hand' || slot === 'uppr') return slot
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
