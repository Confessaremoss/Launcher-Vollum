import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advance, newKey, removeKey, sampleTrack, setKey } from '../src/animator/timeline.ts'

const at = (frame: number, x: number, ease: 'linear' | 'ease' = 'linear') => ({ ...newKey(frame), pos: [x, 0, 0] as [number, number, number], ease })

test('sem chaves não há pose', () => {
  assert.equal(sampleTrack([], 10), null)
})

test('antes da primeira e depois da última chave segura o valor', () => {
  const keys = [at(10, 1), at(20, 3)]
  assert.deepEqual(sampleTrack(keys, 0)?.pos, [1, 0, 0])
  assert.deepEqual(sampleTrack(keys, 99)?.pos, [3, 0, 0])
})

test('linear interpola no meio', () => {
  assert.deepEqual(sampleTrack([at(0, 0), at(10, 2)], 5)?.pos, [1, 0, 0])
})

test('ease fica mais perto da chave no começo e igual no meio', () => {
  const keys = [at(0, 0, 'ease'), at(10, 1)]
  assert.ok(sampleTrack(keys, 2)!.pos[0] < 0.2)
  assert.equal(sampleTrack(keys, 5)!.pos[0], 0.5)
})

test('chaves fora de ordem funcionam', () => {
  assert.deepEqual(sampleTrack([at(10, 2), at(0, 0)], 5)?.pos, [1, 0, 0])
})

test('setKey troca a chave do mesmo quadro e ordena', () => {
  const keys = setKey(setKey([at(10, 1)], at(0, 0)), at(10, 5))
  assert.deepEqual(keys.map((k) => [k.frame, k.pos[0]]), [[0, 0], [10, 5]])
  assert.deepEqual(removeKey(keys, 0).map((k) => k.frame), [10])
})

test('advance faz loop ou para no fim', () => {
  assert.equal(advance(89, 1 / 30 * 2, { fps: 30, frames: 90, loop: true }).frame.toFixed(3), '1.000')
  assert.deepEqual(advance(89, 1, { fps: 30, frames: 90, loop: false }), { frame: 90, ended: true })
})
