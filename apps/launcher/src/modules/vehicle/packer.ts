// Pacote FiveM do módulo Carros: stream/ (yft e _hi.yft editados, ytd com as texturas trocadas),
// data/ (metas + handling editado), fxmanifest e scripts de blindagem finita.
import { api } from '../../api'
import { zip } from '../../animator/export/zip'
import { armorFiles, fxmanifest, windowIndex } from './armorScript'
import type { HandlingState } from './handling'
import type { Edits, Vehicle } from './store'
import { UserError } from '../../messages'

export const FULL_ARMOR = 999
export const materialFor = (level: number) => (level === 0 ? 120 : level === 16 ? 122 : 123)

/** PNG → pixels RGBA no tamanho exato da textura original. */
async function rgbaOf(png: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const bmp = await createImageBitmap(new Blob([new Uint8Array(png)], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const c = new OffscreenCanvas(w, h)
  const g = c.getContext('2d')!
  g.clearRect(0, 0, w, h)
  g.drawImage(bmp, 0, 0, w, h)
  return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer)
}

/** .ytd com só as texturas trocadas regravadas (as outras ficam com os bytes originais). */
export async function editedYtd(v: Vehicle, replaced: Map<string, Uint8Array>): Promise<Uint8Array | null> {
  if (!v.ytd) return null
  let ytd = v.ytd.data
  for (const [slot, png] of replaced) {
    const t = v.textures.find((x) => x.name.toLowerCase() === slot)
    if (!t) continue
    ytd = await api.cw.ytdReplace(ytd, t.name, await rgbaOf(png, t.width, t.height))
  }
  return ytd
}

/** Blindagem avançada (32–128 tiros / Full = material 123) ou edição do _hi.yft = recurso PRO. */
export const needsPro = (v: Vehicle, edits: Edits) => edits.armor.some((a) => materialFor(a.level) === 123) || (!!v.hi && edits.marked.length > 0)

/** editHi = false (plano FREE): o _hi.yft vai sem edição. */
/** Vidros com nível finito sem contador no jogo (o 123 sem script quebraria nunca = full). */
export function armorWithoutCounter(edits: Edits): string[] {
  return edits.armor.filter((a) => a.level !== 0 && a.level !== 16 && a.level !== FULL_ARMOR && windowIndex(a.bone) === undefined).map((a) => a.bone || `filho ${a.child}`)
}

export async function buildPack(v: Vehicle, edits: Edits, handling: HandlingState | null, replaced: Map<string, Uint8Array>, editHi = true): Promise<Uint8Array> {
  const orphan = armorWithoutCounter(edits)
  if (orphan.length) throw new UserError(`Blindagem finita sem contador no jogo para: ${orphan.join(', ')}. Use 16 tiros ou Full nesses vidros.`)
  const args = { remove: edits.marked, glass: edits.armor.map((a) => ({ child: a.child, material: materialFor(a.level) })) }
  const edited = args.remove.length > 0 || args.glass.length > 0
  const yft = edited ? await api.cw.vehicleEdit(v.yft.data, args) : v.yft.data
  const root = v.name
  const enc = new TextEncoder()
  const files: Array<{ path: string; data: Uint8Array }> = [{ path: `${root}/stream/${v.yft.name}`, data: yft }]
  // _hi.yft recebe as mesmas remoções e vidros (casados pelo .yft principal), senão a peça volta de perto.
  if (v.hi) files.push({ path: `${root}/stream/${v.hi.name}`, data: edited && editHi ? await api.cw.vehicleEdit(v.yft.data, args, v.hi.data) : v.hi.data })
  const ytd = await editedYtd(v, replaced)
  if (v.ytd && ytd) files.push({ path: `${root}/stream/${v.ytd.name}`, data: ytd })
  const metas = v.metas.filter((m) => m.name.toLowerCase() !== 'handling.meta')
  for (const m of metas) files.push({ path: `${root}/data/${m.name}`, data: m.data })
  const names = metas.map((m) => m.name)
  if (handling) { files.push({ path: `${root}/data/handling.meta`, data: enc.encode(handling.xml) }); names.push('handling.meta') }
  const hits: Record<string, number> = {}
  for (const a of edits.armor) if (a.level !== 0 && a.level !== 16 && a.level !== FULL_ARMOR) hits[a.bone] = a.level
  const scripts = Object.keys(hits).length ? armorFiles(v.name, hits) : []
  for (const f of scripts) files.push({ path: `${root}/${f.path}`, data: enc.encode(f.text) })
  files.push({ path: `${root}/fxmanifest.lua`, data: enc.encode(fxmanifest(names, scripts.length > 0)) })
  return zip(files)
}
