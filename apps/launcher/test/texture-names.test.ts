import test from 'node:test'
import assert from 'node:assert/strict'
import { suggestTexName, validTexName, ytdProblem } from '../src/animator/export/textureNames.ts'

test('textura de arma: nome do .ytd e das texturas', () => {
  assert.equal(suggestTexName('Gun_Body Metal'), 'gun_body_metal')
  assert.ok(validTexName('w_vl_teia'))
  assert.equal(validTexName('W_VL'), false)
  assert.equal(ytdProblem('w_vl_teia', ['gun_body']), null)
  assert.match(ytdProblem('W VL', ['a']) ?? '', /\.ytd inválido/)
  assert.match(ytdProblem('w', []) ?? '', /Nenhuma textura/)
  assert.match(ytdProblem('w', ['a', 'a']) ?? '', /mesmo nome/)
  assert.match(ytdProblem('w', ['ok', 'Ruim']) ?? '', /inválido: "Ruim"/)
})
