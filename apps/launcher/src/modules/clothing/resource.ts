// Resource FiveM das roupas (padrão do grzyClothTool): stream/ com nomes por coleção,
// <ped>_<colecao>.meta por gênero e fxmanifest com os dois data_file.
import type { ZipEntry } from '../../animator/export/zip'
import { addonStreamName, type Gender } from './names.ts'
import { drawableNumbers, type ClothPiece } from './store.ts'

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

export function buildClothResource(pieces: readonly ClothPiece[], collection: string, texture: TextureBytes): ZipEntry[] {
  const root = collection
  const numbers = drawableNumbers(pieces)
  const genders = (['mp_m_freemode_01', 'mp_f_freemode_01'] as const).filter((g) => pieces.some((p) => p.gender === g))
  const files: ZipEntry[] = [{ path: `${root}/fxmanifest.lua`, data: fxmanifest(genders, collection) }]
  for (const g of genders) files.push({ path: `${root}/${g}_${collection}.meta`, data: shopMeta(g, collection) })
  for (const p of pieces) {
    const n = numbers.get(p.id) ?? 0
    files.push({ path: `${root}/stream/${addonStreamName(p.gender, collection, p.slot, n)}`, data: p.ydd.data })
    p.textures.forEach((_, i) => files.push({ path: `${root}/stream/${addonStreamName(p.gender, collection, p.slot, n, i)}`, data: texture(p, i) }))
  }
  files.push({
    path: `${root}/LEIA-ME.txt`,
    data: `Coloque a pasta "${collection}" em resources/ e adicione "ensure ${collection}" no server.cfg.

ATENÇÃO: falta o arquivo da coleção (${genders.map((g) => `${g}_${collection}.ymt`).join(', ')}).
O VELLUM ainda não gera o .ymt. Sem ele o FiveM não registra as peças novas.
Enquanto isso: abra esta pasta no grzyClothTool (Add-on > Open) e use Build para gerar o .ymt,
ou crie no CodeWalker a partir do .ymt de outra coleção.
`,
  })
  return files
}
