import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEFAULT_LOCALE, registerLocale, tr, useLocaleForTest, storedLocale } from '../src/i18n/index.ts'

const load = (id: string) => JSON.parse(readFileSync(new URL(`../src/locales/${id}.json`, import.meta.url), 'utf8')) as Record<string, string>
const en = load('en'), pt = load('pt'), es = load('es')

test('inglês é o padrão e sem storage o idioma é en', () => {
  assert.equal(DEFAULT_LOCALE, 'en')
  assert.equal(storedLocale(), 'en')
})

test('os três catálogos têm as mesmas chaves e nenhum valor vazio', () => {
  const keys = Object.keys(en).sort()
  assert.ok(keys.length > 700)
  assert.deepEqual(Object.keys(pt).sort(), keys)
  assert.deepEqual(Object.keys(es).sort(), keys)
  for (const d of [en, pt, es]) for (const [k, v] of Object.entries(d)) assert.ok(v.trim(), `vazio: ${k}`)
})

test('tr: idioma escolhido → en → texto-fonte', () => {
  registerLocale('en', { 'Sair': 'Sign out', 'Só no en': 'Only in en' })
  registerLocale('es', { 'Sair': 'Salir' })
  useLocaleForTest('es')
  assert.equal(tr('Sair'), 'Salir')
  assert.equal(tr('Só no en'), 'Only in en')
  assert.equal(tr('Texto novo sem tradução'), 'Texto novo sem tradução')
  useLocaleForTest('en')
  assert.equal(tr('Sair'), 'Sign out')
})

test('catálogo real: telas principais em inglês por padrão', () => {
  registerLocale('en', en); registerLocale('pt', pt); registerLocale('es', es)
  useLocaleForTest('en')
  assert.equal(tr('Licenças'), 'Licenses')
  assert.equal(tr('Sair deste PC'), 'Sign out of this PC')
  useLocaleForTest('pt')
  assert.equal(tr('Wheel force vs. drag'), 'Força na roda vs. arrasto')
  useLocaleForTest('es')
  assert.equal(tr('Licenças'), 'Licencias')
  useLocaleForTest('en')
})
