import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildClothResource, fxmanifest } from '../src/modules/clothing/resource.ts'
import type { ClothPiece } from '../src/modules/clothing/store.ts'

const piece = (id: string, gender: ClothPiece['gender'], slot: ClothPiece['slot'], textures = 1): ClothPiece => ({
  id, name: id, gender, slot, flags: 0, ydd: { name: 'x.ydd', data: new Uint8Array([1]) },
  textures: Array.from({ length: textures }, (_, i) => ({ id: `${id}t${i}`, name: `t${i}.ytd`, data: new Uint8Array([2]) })),
})

test('fxmanifest registra o meta dos dois gêneros', () => {
  const out = fxmanifest(['mp_m_freemode_01', 'mp_f_freemode_01'], 'loja')
  assert.match(out, /data_file 'SHOP_PED_APPAREL_META_FILE' 'mp_m_freemode_01_loja.meta'/)
  assert.match(out, /data_file 'SHOP_PED_APPAREL_META_FILE' 'mp_f_freemode_01_loja.meta'/)
})

test('numera 000, 001 por gênero e slot e nomeia texturas a, b', () => {
  const files = buildClothResource([piece('a', 'mp_m_freemode_01', 'jbib', 2), piece('b', 'mp_m_freemode_01', 'jbib'), piece('c', 'mp_f_freemode_01', 'jbib')], 'loja', (p, i) => p.textures[i]!.data)
  const paths = files.map((f) => f.path)
  assert.ok(paths.includes('loja/stream/mp_m_freemode_01_loja^jbib_000_u.ydd'))
  assert.ok(paths.includes('loja/stream/mp_m_freemode_01_loja^jbib_diff_000_b_uni.ytd'))
  assert.ok(paths.includes('loja/stream/mp_m_freemode_01_loja^jbib_001_u.ydd'))
  assert.ok(paths.includes('loja/stream/mp_f_freemode_01_loja^jbib_000_u.ydd'))
  assert.ok(paths.includes('loja/mp_f_freemode_01_loja.meta'))
})

test('ymtSpec agrupa por componente na ordem dos drawables e ignora props', async () => {
  const { ymtSpec } = await import('../src/modules/clothing/resource.ts')
  const spec = ymtSpec([piece('a', 'mp_m_freemode_01', 'jbib', 3), piece('b', 'mp_m_freemode_01', 'lowr'), piece('c', 'mp_m_freemode_01', 'jbib', 2), piece('d', 'mp_m_freemode_01', 'p_head'), piece('e', 'mp_f_freemode_01', 'jbib')], 'mp_m_freemode_01')
  assert.deepEqual(spec, [{ comp: 4, drawables: [{ textures: 1 }] }, { comp: 11, drawables: [{ textures: 3 }, { textures: 2 }] }])
})

test('com .ymt o pack leva o arquivo no stream e o LEIA-ME não reclama', () => {
  const files = buildClothResource([piece('a', 'mp_m_freemode_01', 'jbib')], 'loja', (p, i) => p.textures[i]!.data, new Map([['mp_m_freemode_01', new Uint8Array([7])]]))
  assert.ok(files.some((f) => f.path === 'loja/stream/mp_m_freemode_01_loja.ymt'))
  assert.doesNotMatch(String(files.find((f) => f.path.endsWith('LEIA-ME.txt'))!.data), /falta o arquivo/)
})

test('peça sem .ytd não gera pacote (sairia sem textura no jogo)', () => {
  assert.throws(() => buildClothResource([piece('nua', 'mp_m_freemode_01', 'jbib', 0)], 'loja', () => new Uint8Array([2])), /nua: sem textura/)
})
