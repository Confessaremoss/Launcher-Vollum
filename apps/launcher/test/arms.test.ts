import { test } from 'node:test'
import assert from 'node:assert/strict'

// glb mínimo só com o JSON (min/max do POSITION) para testar a leitura da extensão.
function fakeGlb(maxX: number): ArrayBuffer {
  const json = JSON.stringify({ meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ min: [-maxX, 0, -0.1], max: [maxX, 1.7, 0.1] }] })
  const pad = (4 - (json.length % 4)) % 4
  const body = new TextEncoder().encode(json + ' '.repeat(pad))
  const buf = new ArrayBuffer(20 + body.length)
  const v = new DataView(buf)
  v.setUint32(0, 0x46546c67, true); v.setUint32(4, 2, true); v.setUint32(8, buf.byteLength, true)
  v.setUint32(12, body.length, true); v.setUint32(16, 0x4e4f534a, true)
  new Uint8Array(buf, 20).set(body)
  return buf
}

test('braços automáticos pela extensão da manga', async () => {
  const { autoArms, glbExtent } = await import('../src/modules/clothing/bodyMath.ts')
  assert.equal(glbExtent(fakeGlb(0.8))?.maxX, 0.8)
  const full = fakeGlb(0.8)
  assert.equal(autoArms(fakeGlb(0.75), full), 'hands')
  assert.equal(autoArms(fakeGlb(0.5), full), 'short')
  assert.equal(autoArms(fakeGlb(0.25), full), 'full')
  assert.equal(autoArms(null, full), 'full')
})

test('stripShorts tira a ilha da cintura e mantém as pernas', async () => {
  const { stripShorts } = await import('../src/modules/clothing/bodyMath.ts')
  // Perna (desce até y=-1) e short (só na cintura, y de -0.2 a 0.1).
  const pos = [
    0, -1, 0, 0.1, -1, 0, 0, -0.1, 0,
    0, -0.2, 0.2, 0.2, -0.2, 0.2, 0, 0.1, 0.2,
  ]
  const keep = stripShorts(pos, [0, 1, 2, 3, 4, 5])
  assert.deepEqual(keep, [0, 1, 2])
  // Sem nada para tirar: devolve tudo.
  assert.deepEqual(stripShorts(pos.slice(0, 9), [0, 1, 2]), [0, 1, 2])
})
