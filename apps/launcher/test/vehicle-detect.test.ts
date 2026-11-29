import { test } from 'node:test'
import assert from 'node:assert/strict'
import { windowIndex } from '../src/modules/vehicle/armorScript.ts'

test('blindagem: índice do vidro aceita as variações dos modelos addon', () => {
  assert.equal(windowIndex('window_lf'), 0)
  assert.equal(windowIndex('WINDOW_RF1'), 1)
  assert.equal(windowIndex('window_lm1'), 4)
  assert.equal(windowIndex('windscreen'), 6)
  assert.equal(windowIndex('windscreen_f'), 6)
  assert.equal(windowIndex('windshield'), 6)
  assert.equal(windowIndex('windscreen_r'), 7)
  assert.equal(windowIndex('chassis'), undefined)
})
