// Timeline de keyframes do Gun Animator: posição, rotação e escala por peça ou anexo,
// com interpolação linear ou suave entre as chaves. Funções puras (testadas em test/timeline.test.ts).
import type { Vec3 } from './types'

export type Ease = 'linear' | 'ease'

export type Keyframe = {
  frame: number
  /** Deslocamento em metros a partir da posição original. */
  pos: Vec3
  /** Rotação em graus (X, Y, Z) somada à original. */
  rot: Vec3
  scale: Vec3
  /** Como chegar ATÉ a próxima chave. */
  ease: Ease
}

/** Alvo: `part:<malha>` para uma peça da arma, `attach:<id>` para um anexo. */
export type Track = { target: string; keys: Keyframe[] }

export type Timeline = { fps: number; frames: number; loop: boolean; tracks: Track[] }

export type Pose = { pos: Vec3; rot: Vec3; scale: Vec3 }

export const REST: Pose = { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] }

export function newTimeline(): Timeline {
  return { fps: 30, frames: 90, loop: true, tracks: [] }
}

export function newKey(frame: number, pose: Pose = REST): Keyframe {
  return { frame, pos: [...pose.pos], rot: [...pose.rot], scale: [...pose.scale], ease: 'ease' }
}

const smooth = (t: number) => t * t * (3 - 2 * t)
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** Pose da trilha no quadro (aceita quadro fracionado). Sem chaves: null. */
export function sampleTrack(keys: readonly Keyframe[], frame: number): Pose | null {
  if (keys.length === 0) return null
  const sorted = [...keys].sort((a, b) => a.frame - b.frame)
  const first = sorted[0]!
  const last = sorted[sorted.length - 1]!
  if (frame <= first.frame) return { pos: [...first.pos], rot: [...first.rot], scale: [...first.scale] }
  if (frame >= last.frame) return { pos: [...last.pos], rot: [...last.rot], scale: [...last.scale] }
  let i = 0
  while (sorted[i + 1]!.frame < frame) i++
  const a = sorted[i]!
  const b = sorted[i + 1]!
  const raw = (frame - a.frame) / (b.frame - a.frame)
  const t = a.ease === 'ease' ? smooth(raw) : raw
  return { pos: mix(a.pos, b.pos, t), rot: mix(a.rot, b.rot, t), scale: mix(a.scale, b.scale, t) }
}

/** Grava (ou troca) a chave no quadro dado, mantendo a lista ordenada. */
export function setKey(keys: readonly Keyframe[], key: Keyframe): Keyframe[] {
  return [...keys.filter((k) => k.frame !== key.frame), key].sort((a, b) => a.frame - b.frame)
}

export function removeKey(keys: readonly Keyframe[], frame: number): Keyframe[] {
  return keys.filter((k) => k.frame !== frame)
}

/** Avança o quadro respeitando loop; sem loop, para no último. */
export function advance(frame: number, dtSeconds: number, tl: Pick<Timeline, 'fps' | 'frames' | 'loop'>): { frame: number; ended: boolean } {
  const next = frame + dtSeconds * tl.fps
  const end = Math.max(1, tl.frames)
  if (next < end) return { frame: next, ended: false }
  if (tl.loop) return { frame: next % end, ended: false }
  return { frame: end, ended: true }
}
