import { api } from '../../api'

/** PNG da textura difusa do .ytd (a que tem "diff" no nome; senão a primeira). */
export async function diffusePng(ytd: Uint8Array): Promise<Uint8Array | null> {
  try {
    const info = await api.explorer.ytdInfo(ytd)
    if (!info.length) return null
    const i = Math.max(0, info.findIndex((t) => /diff/i.test(t.name)))
    return await api.explorer.ytdTexture(ytd, i, 'png')
  } catch {
    return null
  }
}
