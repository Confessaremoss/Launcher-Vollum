// Contas puras do corpo (testadas em test/arms.test.ts).
export type Arms = 'auto' | 'full' | 'short' | 'hands'

/** Maior |x| e altura dos vértices de um glb (lido do min/max do POSITION, sem montar a malha). */
export function glbExtent(glb: ArrayBuffer): { maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } | null {
  try {
    const view = new DataView(glb)
    const len = view.getUint32(12, true)
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, len))) as {
      meshes?: Array<{ primitives: Array<{ attributes: { POSITION?: number } }> }>
      accessors?: Array<{ min?: number[]; max?: number[] }>
    }
    let maxX = 0
    let minY = Infinity
    let maxY = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const m of json.meshes ?? []) for (const p of m.primitives) {
      const a = p.attributes.POSITION !== undefined ? json.accessors?.[p.attributes.POSITION] : undefined
      if (!a?.min || !a.max) continue
      maxX = Math.max(maxX, Math.abs(a.min[0] ?? 0), Math.abs(a.max[0] ?? 0))
      minY = Math.min(minY, a.min[1] ?? 0)
      maxY = Math.max(maxY, a.max[1] ?? 0)
      minZ = Math.min(minZ, a.min[2] ?? 0)
      maxZ = Math.max(maxZ, a.max[2] ?? 0)
    }
    return maxX > 0 ? { maxX, minY, maxY, minZ: Number.isFinite(minZ) ? minZ : 0, maxZ: Number.isFinite(maxZ) ? maxZ : 0 } : null
  } catch {
    return null
  }
}

/** Alcance do braço (maior |x|) do corpo freemode em pose A. */
export const FREEMODE_REACH = 0.593

/**
 * Braços automáticos pela peça de tronco: compara até onde a manga vai (|x| máximo) com o alcance
 * do braço completo. Manga longa → só mãos; manga curta → manga curta; regata → braço completo.
 */
export function autoArms(sleeve: ArrayBuffer | null, fullArms: ArrayBuffer | null): Exclude<Arms, 'auto'> {
  if (!sleeve) return 'full'
  const s = glbExtent(sleeve)
  // Sem o braço do GTA no catálogo: alcance do corpo freemode em pose A (~0,59 m).
  const reach = fullArms ? glbExtent(fullArms)?.maxX : FREEMODE_REACH
  if (!s || !reach) return 'full'
  const r = s.maxX / reach
  if (r >= 0.82) return 'hands'
  if (r >= 0.45) return 'short'
  return 'full'
}


/** Medidas das pernas e pés do manequim cru, tiradas da calça e do sapato base do GTA (que não aparecem). */
export type LegFrame = { waistY: number; ankleY: number; soleY: number; hipX: number; legZ: number; footZ: number; footLen: number }

export function legFrame(lowr: ArrayBuffer | null, feet: ArrayBuffer | null): LegFrame | null {
  const l = lowr ? glbExtent(lowr) : null
  if (!l) return null
  const f = feet ? glbExtent(feet) : null
  const soleY = f ? f.minY : l.minY - 0.08
  const ankleY = f ? Math.min(f.maxY, l.minY + 0.1) : l.minY
  return {
    waistY: l.maxY,
    ankleY,
    soleY,
    // A calça base é folgada: o quadril liso fica bem mais estreito que ela.
    hipX: Math.min(l.maxX * 0.62, 0.17),
    legZ: (l.minZ + l.maxZ) / 2,
    footZ: f ? (f.minZ + f.maxZ) / 2 : (l.minZ + l.maxZ) / 2,
    footLen: f ? Math.max(0.16, Math.min(0.3, f.maxZ - f.minZ)) : 0.24,
  }
}
