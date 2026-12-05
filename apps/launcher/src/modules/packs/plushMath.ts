// Matemática do encaixe da pelúcia nos eixos do GTA (X direita, Y frente, Z cima), pura e testável.
// AttachEntityToEntity aplica posição e rotação NO ESPAÇO DO OSSO; a prévia usa o mesmo cálculo com o esqueleto
// de bind do personagem do jogo (lido do .ydd do usuário), então o que se vê no launcher é o que o jogo faz
// com o personagem parado na pose de bind (a animação do emote ainda mexe o osso no jogo).
import type { BoneXf } from '../../api'

export type V3 = [number, number, number]
/** Matriz 3×3 em linhas (m[0..2] = 1ª linha). Colunas = eixos locais no espaço do pai. */
export type M3 = [number, number, number, number, number, number, number, number, number]
export type Frame = { o: V3; m: M3 }

/** Ordem de rotação usada no AttachEntityToEntity do script gerado. */
export const ROTATION_ORDER = 2

const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

export function mul(a: M3, b: M3): M3 {
  const r = new Array(9).fill(0) as M3
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!
  return r
}
export const apply = (m: M3, v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
export const transpose = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]

const rx = (a: number): M3 => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)]
const ry = (a: number): M3 => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)]
const rz = (a: number): M3 => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1]

/**
 * Euler do GTA (graus) → matriz. Ordem 2 (YXZ): gira em Y, depois X, depois Z nos eixos fixos = Rz·Rx·Ry
 * (a mesma do GetEntityRotation padrão). Ordem 1 (XZY) = Ry·Rz·Rx (a dos emotes de onde vieram os presets).
 */
export function eulerMatrix(rot: V3, order: 1 | 2 = ROTATION_ORDER): M3 {
  const [a, b, c] = rot.map(rad) as V3
  return order === 2 ? mul(rz(c), mul(rx(a), ry(b))) : mul(ry(b), mul(rz(c), rx(a)))
}

/** Matriz → Euler da ordem 2 (graus), arredondado a 0,1°. */
export function eulerOrder2(m: M3): V3 {
  const sa = Math.max(-1, Math.min(1, m[7]))
  const a = Math.asin(sa)
  let b: number, c: number
  if (Math.abs(sa) < 0.9999) { b = Math.atan2(-m[6], m[8]); c = Math.atan2(-m[1], m[4]) } else { b = 0; c = Math.atan2(m[3], m[0]) }
  const r = (x: number) => Math.round(deg(x) * 10) / 10 || 0
  return [r(a), r(b), r(c)]
}

/** Rotação escrita para a ordem 1 → mesma orientação na ordem 2. */
export const fromOrder1 = (rot: V3): V3 => eulerOrder2(eulerMatrix(rot, 1))

function quat([x, y, z, w]: [number, number, number, number]): M3 {
  const n = Math.hypot(x, y, z, w) || 1
  x /= n; y /= n; z /= n; w /= n
  return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]
}

/** Esqueleto de bind (transformações locais ao pai) → origem e eixos de cada osso no espaço do personagem, por tag. */
export function worldFrames(bones: readonly BoneXf[]): Map<number, Frame> {
  const world: Array<Frame | null> = bones.map(() => null)
  const at = (i: number, guard = 0): Frame => {
    const hit = world[i]
    if (hit) return hit
    const b = bones[i]!
    const local: Frame = { o: [...b.t] as V3, m: quat(b.q) }
    const p = b.parent >= 0 && b.parent < bones.length && b.parent !== i && guard < 256 ? at(b.parent, guard + 1) : null
    const f = p ? { o: add(p.o, apply(p.m, local.o)), m: mul(p.m, local.m) } : local
    world[i] = f
    return f
  }
  const out = new Map<number, Frame>()
  bones.forEach((b, i) => out.set(b.tag, at(i)))
  return out
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

/** Onde a pelúcia fica (eixos do personagem): osso · deslocamento · rotação, igual ao AttachEntityToEntity. */
export function attachFrame(bone: Frame, pos: V3, rot: V3): Frame {
  return { o: add(bone.o, apply(bone.m, pos)), m: mul(bone.m, eulerMatrix(rot)) }
}

/** Deslocamento no espaço do personagem → no espaço do osso (para mover com G nos eixos certos). */
export const toBoneLocal = (bone: Frame, v: V3): V3 => apply(transpose(bone.m), v)
