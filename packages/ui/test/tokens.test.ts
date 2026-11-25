import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { alpha, colors } from '../src/tokens.ts'

test('paleta tem exatamente as três cores do VELLUM', () => {
  assert.deepEqual(colors, { black: '#000000', wine: '#800020', champagne: '#ECD3B5', silver: '#E9E9E9' })
})

test('alpha gera rgb com opacidade', () => {
  assert.equal(alpha('champagne', 0.5), 'rgb(236 211 181 / 0.5)')
  assert.equal(alpha('black', 0), 'rgb(0 0 0 / 0)')
  assert.equal(alpha('silver', 1), 'rgb(233 233 233 / 1)')
})

test('alpha recusa opacidade fora de [0,1]', () => {
  assert.throws(() => alpha('silver', 1.2))
  assert.throws(() => alpha('silver', -0.1))
  assert.throws(() => alpha('silver', Number.NaN))
})

test('tokens.css não declara nenhum hex fora da paleta', () => {
  const css = readFileSync(new URL('../src/tokens.css', import.meta.url), 'utf8')
  const hexes = css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
  assert.deepEqual(new Set(hexes.map((h) => h.toUpperCase())), new Set(['#000000', '#800020', '#ECD3B5', '#E9E9E9']))
})
