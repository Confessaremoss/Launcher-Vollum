// Corpo base do personagem (mp_m/mp_f_freemode_01) para o "Ver no personagem".
// Vem do catálogo local que o VELLUM Explorer indexa do x64v.rpf do próprio usuário.
import { api } from '../../api'
import { parseClothName, type Gender, type Slot } from './names'

export type BodyPart = { slot: Slot; glb: ArrayBuffer; png: Uint8Array | null }

/** Partes do corpo pelado que formam o manequim. */
export const BODY_SLOTS: Slot[] = ['head', 'uppr', 'lowr', 'hand', 'feet']

const cache = new Map<Gender, BodyPart[]>()
const sep = (p: string) => (p.includes('\\') ? '\\' : '/')

export async function loadBody(gender: Gender): Promise<BodyPart[] | null> {
  const hit = cache.get(gender)
  if (hit) return hit
  const root = await api.explorer.catalogDir()
  const dir = `${root}${sep(root)}${gender}`
  const list = await api.explorer.listDir(dir).catch(() => [])
  if (!list.length) return null
  const parts: BodyPart[] = []
  for (const slot of BODY_SLOTS) {
    const ydd = list.find((f) => { const p = parseClothName(f.name); return p?.kind === 'ydd' && p.slot === slot && p.drawable === 0 })
    if (!ydd) continue
    const ytd = list.find((f) => { const p = parseClothName(f.name); return p?.kind === 'ytd' && p.slot === slot && p.drawable === 0 })
    try {
      const yddBytes = await api.explorer.readFile(`${dir}${sep(dir)}${ydd.name}`)
      const ytdBytes = ytd ? await api.explorer.readFile(`${dir}${sep(dir)}${ytd.name}`) : undefined
      const glb = await api.ydrToGlb(yddBytes, ytdBytes)
      const png = ytdBytes ? await api.explorer.ytdTexture(ytdBytes, 0, 'png').catch(() => null) : null
      parts.push({ slot, glb: glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer, png })
    } catch { /* parte do corpo que não abriu: segue sem ela */ }
  }
  if (!parts.length) return null
  cache.set(gender, parts)
  return parts
}

/** A peça cobre qual parte do corpo (essa parte some para não atravessar). */
export function coveredBody(slot: Slot): Slot | null {
  if (slot === 'lowr' || slot === 'feet' || slot === 'head' || slot === 'hand' || slot === 'uppr') return slot
  return null
}
