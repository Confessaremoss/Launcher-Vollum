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
