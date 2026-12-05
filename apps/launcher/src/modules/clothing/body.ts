// Corpo base do personagem (mp_m/mp_f_freemode_01) para o "No Personagem".
// Vem do catálogo local que o VELLUM Explorer indexa do GTA V do próprio usuário.
// Sem catálogo, o viewport usa um manequim simples e posiciona a peça pelo slot.
import { api, type BoneXf } from '../../api'
import { queryCatalog } from '../asset-explorer/catalog'
import { diffusePng, modelGlb } from './texture'
import type { Gender, Slot } from './names'
import { autoArms, glbExtent, legFrame, type LegFrame } from './bodyMath'

export { autoArms, glbExtent }
export type { LegFrame }

/** strip: tira o short (ilha da cintura) da calça base. */
export type BodyPart = { slot: Slot; glb: ArrayBuffer; png: Uint8Array | null; yUp: boolean; strip?: boolean }

/**
 * Partes do GTA no manequim cru: só cabeça e tronco com braços/mãos (uppr). A calça (lowr_000) e o
 * sapato (feet_000) base não aparecem: a cintura folgada atravessava qualquer blusa. Pernas e pés
 * são lisos, gerados com as medidas deles (legFrame).
 */
export const BODY_SLOTS: Slot[] = ['head', 'uppr']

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
    const page = await queryCatalog(gender, null, `${slot}_${String(d).padStart(3, '0')}`, 0, 100).catch(() => null)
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

/**
 * Manequim base, montado do GTA do próprio usuário (nenhum arquivo do jogo vai no instalador).
 * Masculino: head_000 + uppr (braços) + lowr_014 sem o short (só as pernas) + feet_001; quadril liso
 * entra pelo viewport. Feminino: head_045 + uppr (braços) + lowr_010 (pernas lisas, malha única) +
 * feet_001. Mesmas peças dos corpos de referência enviados, lidas pela mesma conversão das roupas.
 */
const BASE: Record<Gender, { head: number[]; lowr: number; feet: number; strip: boolean }> = {
  mp_m_freemode_01: { head: [0], lowr: 14, feet: 1, strip: false },
  mp_f_freemode_01: { head: [45, 0], lowr: 10, feet: 1, strip: false },
}

export async function loadBody(gender: Gender, arms: Exclude<Arms, 'auto'> = 'full'): Promise<BodyPart[] | null> {
  const base = BASE[gender]
  const parts: BodyPart[] = []
  for (const slot of BODY_SLOTS) {
    const part = await loadPart(gender, slot, slot === 'uppr' ? ARMS_DRAWABLE[arms] : slot === 'head' ? base.head : [0])
    if (part) parts.push(part)
  }
  if (parts.length) {
    const legs = await loadPart(gender, 'lowr', [base.lowr])
    const feet = await loadPart(gender, 'feet', [base.feet])
    if (legs && feet) parts.push(base.strip ? { ...legs, strip: true } : legs, feet)
  }
  return parts.length ? parts : null
}

/** O corpo do masculino já tem pernas e pés do jogo (sem o short). */
export function hasGameLegs(parts: BodyPart[]): boolean {
  return parts.some((p) => p.slot === 'lowr') && parts.some((p) => p.slot === 'feet')
}

/** Medidas das pernas e pés lisos (lidas da calça e do sapato base, que não são exibidos). */
export async function loadLegFrame(gender: Gender): Promise<LegFrame | null> {
  const [lowr, feet] = await Promise.all([loadPart(gender, 'lowr', [0]), loadPart(gender, 'feet', [0])])
  return legFrame(lowr?.glb ?? null, feet?.glb ?? null)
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

/** Corpo (glb) e esqueleto de bind do personagem do jogo, para a prévia de encaixe da pelúcia. null = sem GTA/catálogo. */
export async function characterRig(gender: Gender): Promise<{ glbs: ArrayBuffer[]; bones: BoneXf[] } | null> {
  const parts = await loadBody(gender).catch(() => null)
  if (!parts?.length || parts.some((p) => !p.yUp)) return null
  const page = await queryCatalog(gender, null, 'uppr_000', 0, 100).catch(() => null)
  const item = page?.items.find((i) => i.slot === 'uppr' && i.drawable === 0 && i.source === 'gta' && i.pack === gender) ?? page?.items.find((i) => i.slot === 'uppr')
  if (!item) return null
  const info = await api.cw.ydrBones(await api.explorer.readFile(item.ydd.path)).catch(() => null)
  if (!info?.xf?.length) return null
  return { glbs: parts.map((p) => p.glb), bones: info.xf }
}
