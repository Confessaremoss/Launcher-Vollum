// Projeto do Cloth Studio, compartilhado com o Explorer ("Enviar ao Cloth Studio").
import type { Gender, Slot } from './names'

export type ClothTexture = { id: string; name: string; data: Uint8Array; /** PNG editado no editor externo (vira .ytd no export). */ png?: Uint8Array }
export type ClothPiece = {
  id: string
  name: string
  gender: Gender
  slot: Slot
  ydd: { name: string; data: Uint8Array }
  textures: ClothTexture[]
  /** pedComponentFlags (bits do componente). */
  flags: number
}
export type ClothProject = { version: 1; collection: string; pieces: ClothPiece[] }

const uid = () => Math.random().toString(36).slice(2, 10)
export const newId = uid

let current: ClothProject = { version: 1, collection: 'minhaloja', pieces: [] }
const listeners = new Set<() => void>()

export const clothStore = {
  get: () => current,
  set: (p: ClothProject) => {
    current = p
    for (const l of listeners) l()
  },
  update: (fn: (p: ClothProject) => ClothProject) => clothStore.set(fn(current)),
  subscribe: (l: () => void) => {
    listeners.add(l)
    return () => listeners.delete(l)
  },
}

/** Numeração automática 000, 001... por gênero e slot, na ordem da lista. */
export function drawableNumbers(pieces: readonly ClothPiece[]): Map<string, number> {
  const next = new Map<string, number>()
  const out = new Map<string, number>()
  for (const p of pieces) {
    const k = `${p.gender}|${p.slot}`
    const n = next.get(k) ?? 0
    out.set(p.id, n)
    next.set(k, n + 1)
  }
  return out
}

/** Ctrl+J: mesma malha, texturas copiadas (troque a .ytd depois). */
export function duplicatePiece(p: ClothPiece): ClothPiece {
  return { ...p, id: uid(), name: `${p.name} (cópia)`, textures: p.textures.map((t) => ({ ...t, id: uid() })) }
}
