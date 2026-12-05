import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brakeDistance, fullThrottle, lapTime, redlineKmh, topSpeed } from '../src/modules/handling/model.ts'

const sport = { fInitialDriveForce: 0.26, fInitialDriveMaxFlatVel: 145, nInitialDriveGears: 5, fInitialDragCoeff: 8, fTractionCurveMax: 2.45, fBrakeForce: 0.9, fClutchChangeRateScaleUpShift: 3, fDriveBiasFront: 0.2, fLowSpeedTractionLossMult: 1 }

test('esportivo de série cai na faixa do jogo (final, 0–100, 1/4 de milha)', () => {
  const top = topSpeed(sport)
  assert.ok(top.kmh > 155 && top.kmh < 190, `final ${top.kmh}`)
  const run = fullThrottle(sport)
  assert.ok(run.t100! > 4 && run.t100! < 7.5, `0–100 ${run.t100}`)
  assert.ok(run.quarter!.t > 12 && run.quarter!.t < 16, `1/4 ${run.quarter!.t}`)
  assert.ok(run.t1000! > run.quarter!.t)
})

test('mais força acelera mais; mais arrasto baixa a final; final nunca passa do corte', () => {
  assert.ok(fullThrottle({ ...sport, fInitialDriveForce: 0.4 }).t100! < fullThrottle(sport).t100!)
  assert.ok(topSpeed({ ...sport, fInitialDragCoeff: 14 }).kmh < topSpeed(sport).kmh)
  const fast = { ...sport, fInitialDriveForce: 1.2, fInitialDragCoeff: 0 }
  assert.ok(topSpeed(fast).kmh <= redlineKmh(fast) + 0.01)
  assert.equal(topSpeed(fast).limitedBy, 'redline')
})

test('volta e frenagem reagem a aderência e freio', () => {
  assert.ok(lapTime({ ...sport, fTractionCurveMax: 3 }) < lapTime(sport))
  assert.ok(brakeDistance({ ...sport, fBrakeForce: 1.2 }) < brakeDistance(sport))
  const run = fullThrottle(sport)
  for (let i = 1; i < run.samples.length; i++) assert.ok(run.samples[i]!.x >= run.samples[i - 1]!.x)
})

test('force × drag: curva contínua a cada 2 km/h até a final, na marcha engatada, rpm dentro da faixa', async () => {
  const { forceCurve, rpmIn, gearTop, topSpeed } = await import('../src/modules/handling/model.ts')
  const p = { fInitialDriveForce: 0.32, fInitialDriveMaxFlatVel: 150, nInitialDriveGears: 6, fInitialDragCoeff: 8, fTractionCurveMax: 2.4 }
  const c = forceCurve(p, 2)
  const top = topSpeed(p).kmh
  assert.equal(c[0]!.kmh, 0)
  assert.ok(Math.abs(c.at(-1)!.kmh - top) < 2.01)
  for (let i = 1; i < c.length; i++) {
    assert.ok(c[i]!.kmh - c[i - 1]!.kmh <= 2.0001)
    assert.ok(c[i]!.gear >= c[i - 1]!.gear, 'marcha nunca volta')
    assert.ok(Number.isFinite(c[i]!.force) && c[i]!.force > 0)
  }
  // Todas as marchas usadas até a final aparecem (antes: 1 ponto reto por marcha).
  assert.ok(new Set(c.map((x) => x.gear)).size >= 3)
  assert.equal(rpmIn(p, 2, gearTop(p, 1)), 0)
  assert.equal(rpmIn(p, 2, gearTop(p, 2)), 1)
})

test('frenagem, G lateral e sanity check', async () => {
  const { braking, lateralG, sanityCheck } = await import('../src/modules/handling/model.ts')
  const base = { fInitialDriveForce: 0.3, fInitialDriveMaxFlatVel: 150, nInitialDriveGears: 6, fInitialDragCoeff: 8, fTractionCurveMax: 2.4, fTractionCurveMin: 2.0, fBrakeForce: 0.8, fAntiRollBarForce: 1 }
  const b = braking(base)
  assert.ok(b.meters > 20 && b.meters < 80)
  assert.equal(b.limitedBy, 'brakes')
  assert.ok(Math.abs(lateralG(base, 0) - 1.2) < 1e-9)
  assert.deepEqual(sanityCheck(base), [])
  const spin = sanityCheck({ ...base, fInitialDriveForce: 1.2, fTractionCurveMax: 1.2, fTractionCurveMin: 1.0 })
  assert.ok(spin.some((s) => /patina/.test(s.text)))
  assert.ok(sanityCheck({ ...base, fTractionCurveMin: 3 }).some((s) => s.level === 'error'))
  const roll = sanityCheck({ ...base, fTractionCurveMax: 3.2 }, '<vecCentreOfMassOffset x="0.0" y="0.0" z="0.20" />')
  assert.ok(roll.some((s) => /capotar/.test(s.text)))
})
