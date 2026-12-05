import { test } from 'node:test'
import assert from 'node:assert/strict'
import { attachFrame, eulerMatrix, eulerOrder2, fromOrder1, toBoneLocal, worldFrames } from '../src/modules/packs/plushMath.ts'
import { clientLua, PRESETS } from '../src/modules/packs/plushScript.ts'

const near = (a: number[], b: number[], e = 1e-6) => a.every((x, i) => Math.abs(x - b[i]!) < e)

test('pelúcia: script usa ordem de rotação 2 e GetPedBoneIndex', () => {
  const lua = clientLua('pack')
  assert.match(lua, /GetPedBoneIndex\(ped, cfg\.bone\)/)
  assert.equal((lua.match(/true, true, false, true, 2, true\)/g) ?? []).length, 2)
  assert.doesNotMatch(lua, /true, true, false, true, 1, true\)/)
})

test('pelúcia: Euler ordem 2 ida e volta; presets da ordem 1 mantêm a orientação', () => {
  for (const r of [[10, 20, 30], [-35, 110, -180], [0, 0, 90]] as Array<[number, number, number]>) assert.ok(near(eulerMatrix(eulerOrder2(eulerMatrix(r))), eulerMatrix(r), 1e-3))
  const p = PRESETS.find((x) => x.id === 'duas_maos')!
  assert.ok(near(eulerMatrix(p.attach.rot, 2), eulerMatrix([-145, 290, 0], 1), 2e-3))
  assert.deepEqual(fromOrder1([0, 0, 90]), [0, 0, 90])
})

test('pelúcia: encaixe no espaço do osso (posição em metros nos eixos do osso), igual ao AttachEntityToEntity', () => {
  // raiz em z=1 girada 90° em Z; mão a 1 m no X da raiz.
  const f = worldFrames([
    { tag: 0, name: 'root', parent: -1, t: [0, 0, 1], q: [0, 0, Math.SQRT1_2, Math.SQRT1_2], s: [1, 1, 1] },
    { tag: 57005, name: 'SKEL_R_Hand', parent: 0, t: [1, 0, 0], q: [0, 0, 0, 1], s: [1, 1, 1] },
  ])
  const hand = f.get(57005)!
  assert.ok(near(hand.o, [0, 1, 1]))
  const at = attachFrame(hand, [0.1, 0, 0], [0, 0, 0])
  assert.ok(near(at.o, [0, 1.1, 1]), 'X do osso aponta para +Y do personagem')
  assert.ok(near(toBoneLocal(hand, [0, 0.1, 0]), [0.1, 0, 0]))
})
