import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

type Tree = { [k: string]: string | Tree }
const load = (l: string) => JSON.parse(readFileSync(new URL(`../../messages/${l}.json`, import.meta.url), 'utf8')) as Tree
function keys(t: Tree, prefix = ''): string[] {
  return Object.entries(t).flatMap(([k, v]) => (typeof v === 'string' ? [prefix + k] : keys(v, `${prefix}${k}.`)))
}

test('pt-BR e en têm as mesmas chaves', () => {
  assert.deepEqual(keys(load('en')).sort(), keys(load('pt-BR')).sort())
})

test('todo código de erro/info das actions de auth tem mensagem', () => {
  const src = readFileSync(new URL('../../src/lib/auth/actions.ts', import.meta.url), 'utf8')
  const pt = keys(load('pt-BR'))
  for (const [, kind, code] of src.matchAll(/\b(error|info): '([a-z_]+)'/g)) {
    const key = kind === 'error' ? `auth.errors.${code}` : `auth.info.${code}`
    if (code === 'mfa_ativado') continue // tratado pelo componente (mostra "Ativa")
    assert.ok(pt.includes(key), `falta ${key}`)
  }
})
