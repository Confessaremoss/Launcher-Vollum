import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { errorMessage, MESSAGES } from '../src/messages.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

test('todo código de erro da API e do núcleo Rust tem mensagem em português', () => {
  const api = read('../../../packages/launcher-api/src/handler.ts')
  const rust = ['api.rs', 'lib.rs'].map((f) => read(`../src-tauri/src/${f}`)).join('\n')
  const codes = new Set<string>()
  for (const [, c] of api.matchAll(/fail\(\d+, '([a-z_]+)'\)/g)) codes.add(c!)
  for (const [, c] of rust.matchAll(/ApiError::local\("([a-z_]+)"\)/g)) codes.add(c!)
  for (const [, c] of rust.matchAll(/code: "([a-z_]+)"\.into\(\)/g)) codes.add(c!)
  assert.ok(codes.size > 10)
  for (const c of codes) assert.ok(MESSAGES[c], `falta mensagem para ${c}`)
})

test('erro desconhecido ou fora do formato vira mensagem genérica', () => {
  assert.equal(errorMessage({ status: 500, code: 'algo_novo' }), MESSAGES.erro_desconhecido)
  assert.equal(errorMessage('texto'), MESSAGES.erro_desconhecido)
  assert.equal(errorMessage({ status: 401, code: 'credenciais_invalidas' }), MESSAGES.credenciais_invalidas)
})
