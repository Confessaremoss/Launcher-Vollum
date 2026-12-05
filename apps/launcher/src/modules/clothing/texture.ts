// Modelos e texturas das roupas: primeiro pelo sidecar (CodeWalker), senão pelo leitor Rust antigo.
import { api } from '../../api'
import { errorMessage } from '../../messages'

export type TexInfo = { name: string; width: number; height: number; format: string; levels: number; png: string | null; pngAlpha?: string | null; dds: string | null; error?: string | null }

const toBuffer = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer

/** .ydd/.ydr → glb. yUp: o glb do sidecar já vem de pé; o do leitor antigo pode vir deitado. */
export async function modelGlb(model: Uint8Array, ytd?: Uint8Array, ext: 'ydd' | 'ydr' = 'ydd'): Promise<{ glb: ArrayBuffer; yUp: boolean }> {
  try {
    return { glb: toBuffer(await api.cw.model(model, ext)), yUp: true }
  } catch (e) {
    try { return { glb: toBuffer(await api.ydrToGlb(model, ytd)), yUp: false } } catch { throw e }
  }
}

/**
 * Igual a ytdTextures, mas devolve o motivo quando não sai nada (sidecar e leitor nativo falharam),
 * para a tela explicar em vez de ficar vazia (ex.: .ytd criptografado pelo CFX Escrow).
 */
export async function ytdTexturesDetailed(ytd: Uint8Array): Promise<{ list: TexInfo[]; error: string | null }> {
  try {
    return { list: await api.cw.textures(ytd), error: null }
  } catch (e) {
    const info = await api.explorer.ytdInfo(ytd).catch(() => [])
    if (info.length) return { list: info.map((t) => ({ ...t, png: null, dds: null })), error: null }
    return { list: [], error: errorMessage(e) }
  }
}

/** Lista das texturas do .ytd (com o PNG já decodificado em disco). */
export async function ytdTextures(ytd: Uint8Array): Promise<TexInfo[]> {
  try {
    return await api.cw.textures(ytd)
  } catch {
    const info = await api.explorer.ytdInfo(ytd).catch(() => [])
    return info.map((t) => ({ ...t, png: null, dds: null }))
  }
}

/** Índice da textura difusa: nome com "diff"; senão a primeira que não é normal (_n) nem specular (_s). */
export function diffuseIndex(list: TexInfo[]): number {
  const diff = list.findIndex((t) => /diff/i.test(t.name))
  if (diff >= 0) return diff
  const plain = list.findIndex((t) => !/(_n|_s|_normal|_spec)$/i.test(t.name) && !/normal|spec/i.test(t.name))
  return Math.max(0, plain)
}

/** PNG de uma textura do .ytd (com o alfa original: é o que vai para a exportação). */
export async function texturePng(ytd: Uint8Array, index: number, list?: TexInfo[]): Promise<Uint8Array | null> {
  const t = (list ?? await ytdTextures(ytd))[index]
  const file = t?.pngAlpha ?? t?.png
  if (file) return api.explorer.readFile(file).catch(() => null)
  return api.explorer.ytdTexture(ytd, index, 'png').catch(() => null)
}

/** PNG opaco da textura difusa, para o 3D e as miniaturas. Aceita .ytd ou o próprio .ydd (texturas embutidas). */
export async function diffusePng(ytd: Uint8Array): Promise<Uint8Array | null> {
  const list = await ytdTextures(ytd)
  if (!list.length) return null
  const t = list[diffuseIndex(list)]!
  if (t.png) return api.explorer.readFile(t.png).catch(() => null)
  return api.explorer.ytdTexture(ytd, diffuseIndex(list), 'png').catch(() => null)
}

export type Diffuse = { png: Uint8Array | null; dds: Uint8Array | null; error: string | null; info: TexInfo | null }

/** Textura difusa pronta para o 3D: PNG; se não decodificar, o DDS original (a GPU descomprime DXT). */
export async function diffuse(ytd: Uint8Array): Promise<Diffuse> {
  let list: TexInfo[] = []
  try {
    list = await api.cw.textures(ytd)
  } catch (e) {
    const png = await api.explorer.ytdTexture(ytd, 0, 'png').catch(() => null)
    return { png, dds: null, error: png ? null : String((e as { detail?: string }).detail ?? 'falha ao ler o .ytd'), info: null }
  }
  if (!list.length) return { png: null, dds: null, error: 'o .ytd não tem texturas', info: null }
  const t = list[diffuseIndex(list)]!
  const png = t.png ? await api.explorer.readFile(t.png).catch(() => null) : null
  const dds = !png && t.dds ? await api.explorer.readFile(t.dds).catch(() => null) : null
  return { png, dds, error: png || dds ? null : `${t.name}: ${t.error ?? `formato ${t.format} não decodificado`}`, info: t }
}
