// Contas puras do corpo (testadas em test/arms.test.ts).
export type Arms = 'auto' | 'full' | 'short' | 'hands'

/** Maior |x| e altura dos vértices de um glb (lido do min/max do POSITION, sem montar a malha). */
export function glbExtent(glb: ArrayBuffer): { maxX: number; minY: number; maxY: number } | null {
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
    for (const m of json.meshes ?? []) for (const p of m.primitives) {
      const a = p.attributes.POSITION !== undefined ? json.accessors?.[p.attributes.POSITION] : undefined
      if (!a?.min || !a.max) continue
      maxX = Math.max(maxX, Math.abs(a.min[0] ?? 0), Math.abs(a.max[0] ?? 0))
      minY = Math.min(minY, a.min[1] ?? 0)
      maxY = Math.max(maxY, a.max[1] ?? 0)
    }
    return maxX > 0 ? { maxX, minY, maxY } : null
  } catch {
    return null
  }
}

/**
 * Braços automáticos pela peça de tronco: compara até onde a manga vai (|x| máximo) com o alcance
 * do braço completo. Manga longa → só mãos; manga curta → manga curta; regata → braço completo.
 */
export function autoArms(sleeve: ArrayBuffer | null, fullArms: ArrayBuffer | null): Exclude<Arms, 'auto'> {
  if (!sleeve || !fullArms) return 'full'
  const s = glbExtent(sleeve)
  const f = glbExtent(fullArms)
  if (!s || !f) return 'full'
  const r = s.maxX / f.maxX
  if (r >= 0.82) return 'hands'
  if (r >= 0.45) return 'short'
  return 'full'
}

