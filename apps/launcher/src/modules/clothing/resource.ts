// Resource FiveM das roupas (padrão do grzyClothTool): stream/ com nomes por coleção,
// <ped>_<colecao>.meta por gênero e fxmanifest com os dois data_file.
import type { ZipEntry } from '../../animator/export/zip'
import { COMPONENTS, addonStreamName, isProp, type Gender } from './names.ts'
import { drawableNumbers, type ClothPiece } from './store.ts'
import { UserError } from '../../messages.ts'

export function shopMeta(gender: Gender, collection: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<ShopPedApparel>
  <pedName>${gender}</pedName>
  <dlcName>${collection}</dlcName>
  <fullDlcName>${gender}_${collection}</fullDlcName>
  <eCharacter>SCR_CHAR_MULTIPLAYER</eCharacter>
  <creatureMetaData>MP_CreatureMetadata_${collection}</creatureMetaData>
  <pedOutfits />
  <pedComponents />
  <pedProps />
</ShopPedApparel>
`
}

export function fxmanifest(genders: readonly Gender[], collection: string): string {
  const metas = genders.map((g) => `${g}_${collection}.meta`)
  return `-- Gerado pelo VELLUM Cloth Studio
fx_version 'cerulean'
game 'gta5'

name '${collection}'
description 'Roupas add-on geradas pelo VELLUM'

files {
${metas.map((m) => `  '${m}',`).join('\n')}
}

${metas.map((m) => `data_file 'SHOP_PED_APPAREL_META_FILE' '${m}'`).join('\n')}
`
}

/** Textura final de cada variação: .ytd original ou o PNG editado já convertido. */
export type TextureBytes = (piece: ClothPiece, index: number) => Uint8Array

/** Dados do .ymt de um gênero: componente (índice do jogo) → texturas de cada drawable, na ordem 000, 001... */
export function ymtSpec(pieces: readonly ClothPiece[], gender: Gender): Array<{ comp: number; drawables: Array<{ textures: number }> }> {
  const numbers = drawableNumbers(pieces)
  const byComp = new Map<number, Array<{ n: number; textures: number }>>()
  for (const p of pieces) {
    if (p.gender !== gender || isProp(p.slot)) continue
    const comp = (COMPONENTS as readonly string[]).indexOf(p.slot)
    if (comp < 0) continue
    const list = byComp.get(comp) ?? []
    list.push({ n: numbers.get(p.id) ?? 0, textures: Math.max(1, p.textures.length) })
    byComp.set(comp, list)
  }
  return [...byComp.entries()].sort((a, b) => a[0] - b[0]).map(([comp, list]) => ({ comp, drawables: list.sort((a, b) => a.n - b.n).map((d) => ({ textures: d.textures })) }))
}

export function buildClothResource(pieces: readonly ClothPiece[], collection: string, texture: TextureBytes, ymts: ReadonlyMap<Gender, Uint8Array> = new Map()): ZipEntry[] {
  const root = collection
  const numbers = drawableNumbers(pieces)
  const genders = (['mp_m_freemode_01', 'mp_f_freemode_01'] as const).filter((g) => pieces.some((p) => p.gender === g))
  const files: ZipEntry[] = [{ path: `${root}/fxmanifest.lua`, data: fxmanifest(genders, collection) }]
  for (const g of genders) files.push({ path: `${root}/${g}_${collection}.meta`, data: shopMeta(g, collection) })
  for (const [g, data] of ymts) if (genders.includes(g)) files.push({ path: `${root}/stream/${g}_${collection}.ymt`, data })
  const missing = genders.filter((g) => !ymts.has(g))
  const hasProps = pieces.some((p) => isProp(p.slot))
  for (const p of pieces) {
    const n = numbers.get(p.id) ?? 0
    // Sem .ytd o .ymt declara a textura e o jogo mostra a peça sem textura: não gera pacote quebrado.
    if (!p.textures.length) throw new UserError(`${p.name}: sem textura (.ytd)`)
    files.push({ path: `${root}/stream/${addonStreamName(p.gender, collection, p.slot, n)}`, data: p.ydd.data })
    p.textures.forEach((_, i) => files.push({ path: `${root}/stream/${addonStreamName(p.gender, collection, p.slot, n, i)}`, data: texture(p, i) }))
  }
  files.push({
    path: `${root}/LEIA-ME.txt`,
    data: `Coloque a pasta "${collection}" em resources/ e adicione "ensure ${collection}" no server.cfg.
${missing.length ? `
ATENÇÃO: falta o arquivo da coleção (${missing.map((g) => `${g}_${collection}.ymt`).join(', ')}).
Sem ele o FiveM não registra as peças novas. Gere de novo pelo VELLUM com o leitor do GTA instalado.
` : ''}${hasProps ? `
Props (chapéus, óculos, relógios...) ainda não entram no .ymt desta versão.
` : ''}`,
  })
  return files
}
