// Modelos e texturas das roupas: primeiro pelo sidecar (CodeWalker), senão pelo leitor Rust antigo.
import { api } from '../../api'

export type TexInfo = { name: string; width: number; height: number; format: string; levels: number; png: string | null; dds: string | null }

const toBuffer = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer

/** .ydd/.ydr → glb. yUp: o glb do sidecar já vem de pé; o do leitor antigo pode vir deitado. */
export async function modelGlb(model: Uint8Array, ytd?: Uint8Array, ext: 'ydd' | 'ydr' = 'ydd'): Promise<{ glb: ArrayBuffer; yUp: boolean }> {
  try {
    return { glb: toBuffer(await api.cw.model(model, ext)), yUp: true }
  } catch (e) {
    try { return { glb: toBuffer(await api.ydrToGlb(model, ytd)), yUp: false } } catch { throw e }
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

/** PNG de uma textura do .ytd. */
export async function texturePng(ytd: Uint8Array, index: number, list?: TexInfo[]): Promise<Uint8Array | null> {
  const t = (list ?? await ytdTextures(ytd))[index]
  if (t?.png) return api.explorer.readFile(t.png).catch(() => null)
  return api.explorer.ytdTexture(ytd, index, 'png').catch(() => null)
}

/** PNG da textura difusa (a que tem "diff" no nome; senão a primeira). */
export async function diffusePng(ytd: Uint8Array): Promise<Uint8Array | null> {
  const list = await ytdTextures(ytd)
  if (!list.length) return null
  const i = Math.max(0, list.findIndex((t) => /diff/i.test(t.name)))
  return texturePng(ytd, i, list)
}
