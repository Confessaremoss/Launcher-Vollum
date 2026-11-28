import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCatalog } from '../src/modules/asset-explorer/catalogBuild.ts'

const f = (pack: string, name: string, gender = 'mp_m_freemode_01', source: 'gta' | 'dump' = 'gta') => ({ gender, pack, name, path: `/c/${pack}/${name}`, source })

test('junta ydd e ytd por pack e não mistura base com DLC', () => {
  const items = buildCatalog([
    f('mp_m_freemode_01', 'jbib_000_u.ydd'), f('mp_m_freemode_01', 'jbib_diff_000_a_uni.ytd'), f('mp_m_freemode_01', 'jbib_diff_000_b_uni.ytd'),
    f('mp_m_freemode_01_mp_m_beach', 'jbib_000_u.ydd'), f('mp_m_freemode_01_mp_m_beach', 'jbib_diff_000_a_uni.ytd'),
    f('mp_m_freemode_01', 'jbib_diff_005_a_uni.ytd'),
  ])
  assert.equal(items.length, 2)
  assert.equal(items[0]!.pack, 'mp_m_freemode_01')
  assert.equal(items[0]!.ytds.length, 2)
  assert.equal(items[1]!.ytds.length, 1)
})

test('dump usa o gênero do nome de stream', () => {
  const items = buildCatalog([f('meupack', 'mp_f_freemode_01_loja^lowr_002_u.ydd', '', 'dump')])
  assert.equal(items[0]?.gender, 'mp_f_freemode_01')
  assert.equal(items[0]?.slot, 'lowr')
})
