import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addonStreamName, parseClothName, validCollection } from '../src/modules/clothing/names.ts'

test('lê nomes da base do jogo', () => {
  assert.deepEqual(parseClothName('jbib_012_u.ydd'), { slot: 'jbib', drawable: 12, texture: null, kind: 'ydd', gender: null })
  assert.deepEqual(parseClothName('x64v.rpf/mp_f_freemode_01/jbib_diff_012_c_uni.ytd'), { slot: 'jbib', drawable: 12, texture: 2, kind: 'ytd', gender: null })
  assert.deepEqual(parseClothName('p_head_003.ydd'), { slot: 'p_head', drawable: 3, texture: null, kind: 'ydd', gender: null })
  assert.equal(parseClothName('p_head_diff_003_b.ytd')?.texture, 1)
})

test('lê nomes de stream de add-on com gênero', () => {
  assert.equal(parseClothName('mp_f_freemode_01_minhaloja^lowr_000_u.ydd')?.gender, 'mp_f_freemode_01')
  assert.equal(parseClothName('mp_m_freemode_01^lowr_000_u.ydd')?.gender, 'mp_m_freemode_01')
})

test('ignora o que não é roupa', () => {
  assert.equal(parseClothName('w_pi_pistol.ydr'), null)
  assert.equal(parseClothName('abcd_000_u.ydd'), null)
})

test('nome de stream e prefixo da coleção', () => {
  assert.equal(addonStreamName('mp_f_freemode_01', 'loja', 'jbib', 7), 'mp_f_freemode_01_loja^jbib_007_u.ydd')
  assert.equal(addonStreamName('mp_m_freemode_01', 'loja', 'jbib', 7, 1), 'mp_m_freemode_01_loja^jbib_diff_007_b_uni.ytd')
  assert.equal(addonStreamName('mp_m_freemode_01', 'loja', 'p_eyes', 0, 0), 'mp_m_freemode_01_loja^p_eyes_diff_000_a.ytd')
  assert.ok(validCollection('loja2'))
  assert.ok(!validCollection('Loja'))
  assert.ok(!validCollection('2loja'))
  assert.ok(!validCollection('lo_ja'))
})
