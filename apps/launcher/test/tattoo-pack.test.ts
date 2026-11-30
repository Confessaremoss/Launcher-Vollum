import test from 'node:test'
import assert from 'node:assert/strict'
import { collectionOf, fxmanifest, labelsLua, overlaysXml, shopTattooMeta, zoneProblem, type TattooShopEntry } from '../src/modules/tattoo/pack.ts'

const t = (o: Partial<TattooShopEntry> = {}): TattooShopEntry => ({
  name: 'vtat_tat_000_m', label: 'Dragão', zone: 'ZONE_TORSO', gender: 'male', uv: { x: 0.5, y: 0.5 }, scale: { x: 0.2, y: 0.2 }, rotation: 0, price: 500, ...o,
})

test('tatuagem: overlay XML leva o nameHash da coleção (sem ele o jogo não acha a coleção)', () => {
  const xml = overlaysXml([t()], collectionOf('vtat'))
  assert.match(xml, /<\/presets>\s*<nameHash>vtat_overlays<\/nameHash>\s*<\/PedDecorationCollection>/)
  assert.match(xml, /<txdHash>vtat_tat_000_m<\/txdHash>/)
})

test('tatuagem: shop_tattoo.meta por gênero, zona PDZ e lockHash vazio', () => {
  const meta = shopTattooMeta([t(), t({ name: 'vtat_tat_001_f', gender: 'female', zone: 'ZONE_LEFT_ARM' }), t({ name: 'vtat_tat_002_m', back: true })], 'vtat_overlays')
  assert.match(meta, /<TattooShopItemArray>\s*<TattooShopItems>/)
  assert.match(meta, /<preset>vtat_tat_000_m<\/preset>[\s\S]*<zone>PDZ_TORSO<\/zone>[\s\S]*<eFaction>TATTOO_MP_FM<\/eFaction>/)
  assert.match(meta, /<preset>vtat_tat_001_f<\/preset>[\s\S]*<zone>PDZ_LEFT_ARM<\/zone>[\s\S]*<updateGroup>ARM_LEFT_FULL_SLEEVE<\/updateGroup>[\s\S]*<eFaction>TATTOO_MP_FM_F<\/eFaction>/)
  assert.match(meta, /<preset>vtat_tat_002_m<\/preset>[\s\S]*<eFacing>TATTOO_BACK<\/eFacing>\s*<updateGroup>BACK_FULL<\/updateGroup>/)
  assert.equal((meta.match(/<lockHash \/>/g) ?? []).length, 3)
})

test('tatuagem: fxmanifest registra overlay e shop, e os nomes', () => {
  const fx = fxmanifest('vtat')
  assert.match(fx, /data_file 'PED_OVERLAY_FILE' 'vtat_overlays\.xml'/)
  assert.match(fx, /data_file 'TATTOO_SHOP_DLC_FILE' 'shop_tattoo\.meta'/)
  assert.match(fx, /client_script 'labels\.lua'/)
  assert.match(labelsLua([t({ label: "D'ouro" })]), /AddTextEntry\('vtat_tat_000_m', 'D\\'ouro'\)/)
})

test('tatuagem: zona tem que cair na parte certa do corpo', () => {
  assert.equal(zoneProblem('ZONE_TORSO', 'uppr'), null)
  assert.equal(zoneProblem('ZONE_LEFT_ARM', 'uppr'), null)
  assert.equal(zoneProblem('ZONE_RIGHT_LEG', 'lowr'), null)
  assert.equal(zoneProblem('ZONE_HEAD', 'head'), null)
  assert.match(zoneProblem('ZONE_TORSO', 'lowr') ?? '', /zona ZONE_TORSO/)
  assert.match(zoneProblem('ZONE_LEFT_LEG', 'feet') ?? '', /pé/)
  assert.ok(zoneProblem('ZONE_TORSO', null))
})

test('tatuagem: client tem comando de teste que aplica pelo hash e confere ped/gênero', () => {
  const lua = labelsLua([t()], 'vtat_overlays', 'vtat')
  assert.match(lua, /RegisterCommand\('vtat_tattoo'/)
  assert.match(lua, /local COLLECTION = 'vtat_overlays'/)
  assert.match(lua, /AddPedDecorationFromHashes\(ped, GetHashKey\(COLLECTION\), GetHashKey\(t\.overlay\)\)/)
  assert.match(lua, /`mp_m_freemode_01`/)
})

test('tatuagem: LEIA-ME explica pasta [ADDON], ensure e que config_*.lua não carrega sozinho', async () => {
  const { readme } = await import('../src/modules/tattoo/pack.ts')
  const r = readme('vtat', [t()])
  assert.match(r, /resources\/\[ADDON\]\/vtat\/fxmanifest\.lua/)
  assert.match(r, /ensure vtat/)
  assert.match(r, /NÃO são carregados/)
})
