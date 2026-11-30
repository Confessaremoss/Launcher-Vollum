import test from 'node:test'
import assert from 'node:assert/strict'
import { armorFiles, armorLimits } from '../src/modules/vehicle/armorScript.ts'

test('blindagem 32: limite exato por índice, inclusive em ossos com sufixo (window_lf1, windscreen_f)', () => {
  assert.deepEqual(armorLimits({ window_lf1: 32, windscreen_f: 32, sem_indice: 32 }), [
    { index: 0, bone: 'window_lf1', hits: 32 },
    { index: 6, bone: 'windscreen_f', hits: 32 },
  ])
  const [client, server] = armorFiles('pd', { window_lf1: 32, windscreen_f: 64 })
  // Antes: o servidor usava o mapa exato e gerava "[undefined] = 32" (erro de Lua → contador morto → vidro full).
  assert.doesNotMatch(server!.text, /undefined/)
  assert.match(server!.text, /\[0\] = 32, -- window_lf1/)
  assert.match(server!.text, /\[6\] = 64, -- windscreen_f/)
  assert.match(client!.text, /\[0\] = \{ bone = 'window_lf1', hits = 32 \}/)
})

test('blindagem 32: conta pelo tiro (IsPedShooting) e não exige evento de dano que o vidro 123 não gera', () => {
  const [client, server] = armorFiles('pd', { window_lf: 32 })
  assert.match(client!.text, /IsPedShooting\(ped\)/)
  assert.doesNotMatch(client!.text, /CEventNetworkEntityDamage/)
  assert.match(server!.text, /requireDamageEvent = false/)
  assert.match(server!.text, /if hits\[key\] >= limit then/)
})
