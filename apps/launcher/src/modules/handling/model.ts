// Telemetria analítica do handling.meta: sem física frame a frame no viewport, só contas que
// recalculam na hora. Aproximação do comportamento do GTA V, não o motor do jogo.
//
// Modelo:
//  · força na roda (m/s²) = fInitialDriveForce × 8,8 × relação(marcha) × torque(rpm), 1ª com +60%
//    torque plano até 80% do giro e 55% no corte; upgrades de motor somam até 20% (preset).
//  · relações em progressão geométrica (1ª ≈ 1 + 0,42·(n−1) vezes a última);
//    a marcha g corta em vCorte / relação(g); vCorte (km/h) = fInitialDriveMaxFlatVel × 1,32.
//  · arrasto = fInitialDragCoeff × 0,0001 × v² + rolagem 0,12 m/s² (v em m/s).
//  · aderência limita a aceleração: fTractionCurveMax × 0,55 × g (com perda em baixa em tração traseira).
//  · troca: sem força por 0,5 / fClutchChangeRateScaleUpShift s.
//  · volta: pista sintética de 2,4 km; curva = √(μ·g·R) com μ de fTractionCurveMax e downforce,
//    frenagem = min(fBrakeForce × 8, μ·g) m/s².

export type Params = Record<string, number>
const G = 9.81
const P = (p: Params, k: string, d: number) => (Number.isFinite(p[k]) ? p[k]! : d)

export const redlineKmh = (p: Params) => P(p, 'fInitialDriveMaxFlatVel', 150) * 1.32
const gearsOf = (p: Params) => Math.max(1, Math.min(10, Math.round(P(p, 'nInitialDriveGears', 6))))

/** Torque relativo ao giro (0..1). */
export const torque = (rpm: number) => (rpm <= 0.8 ? 1 : 1 - ((Math.min(1, rpm) - 0.8) / 0.2) * 0.45)

/** Relação da marcha (a última = 1). */
export function ratio(p: Params, g: number): number {
  const n = gearsOf(p)
  if (n === 1) return 1
  const r1 = 1 + 0.42 * (n - 1)
  return r1 ** ((n - g) / (n - 1))
}

/** Velocidade (m/s) em que a marcha g corta. */
export const gearTop = (p: Params, g: number) => redlineKmh(p) / 3.6 / ratio(p, g)

/**
 * Giro normalizado dentro da faixa da marcha: 0 na velocidade em que ela entra (corte da anterior),
 * 1 no corte dela. rpm = clamp((v − vMin(g)) / (vMax(g) − vMin(g)), 0, 1).
 */
export function rpmIn(p: Params, g: number, v: number): number {
  const lo = g <= 1 ? 0 : gearTop(p, g - 1)
  const hi = gearTop(p, g)
  return Math.max(0, Math.min(1, (v - lo) / Math.max(1e-6, hi - lo)))
}

/** Força na roda (m/s²) numa marcha e velocidade, sem limite de aderência: curva de torque × relação da marcha. */
export function wheelForce(p: Params, g: number, v: number): number {
  if (v > gearTop(p, g) * 1.001) return 0
  return P(p, 'fInitialDriveForce', 0.3) * 8.8 * ratio(p, g) * (g === 1 ? 1.6 : 1) * torque(rpmIn(p, g, v))
}

/**
 * Curva contínua de força × velocidade, de 0 à final, a cada `stepKmh` (padrão 2 km/h), sempre na marcha
 * engatada naquela velocidade. É o que o gráfico desenha (antes: um trecho reto por marcha).
 */
export function forceCurve(p: Params, stepKmh = 2): Array<{ kmh: number; force: number; drag: number; gear: number }> {
  const top = topSpeed(p).kmh
  const out: Array<{ kmh: number; force: number; drag: number; gear: number }> = []
  for (let kmh = 0; kmh <= top + 1e-9; kmh += stepKmh) {
    const v = Math.max(0.5, kmh / 3.6)
    const g = bestGear(p, v)
    out.push({ kmh, force: wheelForce(p, g, v), drag: drag(p, v), gear: g })
  }
  if (!out.length || out[out.length - 1]!.kmh < top) {
    const v = top / 3.6, g = bestGear(p, v)
    out.push({ kmh: top, force: wheelForce(p, g, v), drag: drag(p, v), gear: g })
  }
  return out
}

export const drag = (p: Params, v: number) => P(p, 'fInitialDragCoeff', 8) * 0.0001 * v * v + (v > 0.1 ? 0.12 : 0)

/** Aceleração máxima pela aderência (m/s²). */
function gripLimit(p: Params, v: number): number {
  const mu = P(p, 'fTractionCurveMax', 2.4) * 0.55
  const rwd = P(p, 'fDriveBiasFront', 0) < 0.3
  const loss = rwd && v < 15 ? 1 - 0.15 * P(p, 'fLowSpeedTractionLossMult', 1) * (1 - v / 15) : 1
  return mu * G * Math.max(0.4, loss)
}

/** Marcha que entrega mais força nessa velocidade. */
export function bestGear(p: Params, v: number): number {
  const n = gearsOf(p)
  for (let g = 1; g <= n; g++) if (v < gearTop(p, g) * 0.999) return g
  return n
}

/** Velocidade final (km/h): onde a força na marcha cruza o arrasto, limitada pelo corte da última. */
export function topSpeed(p: Params): { kmh: number; gear: number; limitedBy: 'drag' | 'redline' } {
  const n = gearsOf(p)
  const cap = gearTop(p, n)
  for (let v = 0.5; v <= cap; v += 0.05) {
    const g = bestGear(p, v)
    if (wheelForce(p, g, v) <= drag(p, v)) return { kmh: v * 3.6, gear: g, limitedBy: 'drag' }
  }
  return { kmh: cap * 3.6, gear: n, limitedBy: 'redline' }
}

export type Sample = { t: number; x: number; v: number; gear: number; rpm: number }
export type Run = {
  samples: Sample[]
  shifts: Array<{ t: number; x: number; v: number; from: number }>
  t100: number | null
  shiftsBefore100: number
  quarter: { t: number; trapKmh: number } | null
  t1000: number | null
}

/** Arrancada de pé no fundo, do zero até 1000 m. */
export function fullThrottle(p: Params, distance = 1000, dt = 0.01): Run {
  const n = gearsOf(p)
  const shiftTime = 0.5 / Math.max(0.3, P(p, 'fClutchChangeRateScaleUpShift', 3))
  let t = 0, x = 0, v = 0, gear = 1, shifting = 0
  const samples: Sample[] = [{ t: 0, x: 0, v: 0, gear: 1, rpm: 0.2 }]
  const shifts: Run['shifts'] = []
  let t100: number | null = null, quarter: Run['quarter'] = null, t1000: number | null = null
  let every = 0
  while (x < distance && t < 180) {
    const top = gearTop(p, gear)
    if (shifting <= 0 && v >= top * 0.995 && gear < n) {
      shifts.push({ t, x, v, from: gear })
      gear++
      shifting = shiftTime
    }
    const drive = shifting > 0 ? 0 : Math.min(wheelForce(p, gear, v), gripLimit(p, v))
    const a = drive - drag(p, v)
    if (shifting > 0) shifting -= dt
    v = Math.max(0, Math.min(v + a * dt, gearTop(p, n)))
    x += v * dt
    t += dt
    if (t100 === null && v * 3.6 >= 100) t100 = t
    if (quarter === null && x >= 402.336) quarter = { t, trapKmh: v * 3.6 }
    if (t1000 === null && x >= 1000) t1000 = t
    if (++every % 5 === 0) samples.push({ t, x, v, gear, rpm: Math.min(1, Math.max(0.2, v / gearTop(p, gear))) })
    // Se nunca chega (força ≤ arrasto antes da distância), para quando estabiliza.
    if (t > 20 && Math.abs(a) < 1e-4 && drive === 0 && shifting <= 0) break
  }
  samples.push({ t, x, v, gear, rpm: Math.min(1, Math.max(0.2, v / gearTop(p, gear))) })
  return { samples, shifts, t100, shiftsBefore100: shifts.filter((s) => t100 === null || s.t < t100).length, quarter, t1000 }
}

/** Interpola a amostra em t (para animar a arrancada). */
export function at(run: Run, t: number): Sample {
  const s = run.samples
  if (t <= 0) return s[0]!
  let lo = 0, hi = s.length - 1
  if (t >= s[hi]!.t) return s[hi]!
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m]!.t <= t) lo = m; else hi = m }
  const a = s[lo]!, b = s[hi]!, k = (t - a.t) / Math.max(1e-6, b.t - a.t)
  return { t, x: a.x + (b.x - a.x) * k, v: a.v + (b.v - a.v) * k, gear: k < 0.5 ? a.gear : b.gear, rpm: a.rpm + (b.rpm - a.rpm) * k }
}

/** Pista sintética: retas (raio 0) e curvas (raio em m). Total ≈ 2,4 km. */
export const LAP: Array<{ len: number; r: number }> = [
  { len: 420, r: 0 }, { len: 90, r: 35 }, { len: 260, r: 0 }, { len: 140, r: 90 }, { len: 180, r: 0 },
  { len: 60, r: 22 }, { len: 330, r: 0 }, { len: 120, r: 60 }, { len: 210, r: 0 }, { len: 110, r: 140 },
  { len: 240, r: 0 }, { len: 80, r: 28 }, { len: 160, r: 0 },
]
export const LAP_METERS = LAP.reduce((s, x) => s + x.len, 0)

/** Tempo de volta (s): limite de curva, aceleração pela força na roda e frenagem, ida e volta. */
export function lapTime(p: Params, step = 2): number {
  const pts: number[] = []
  const muLat = P(p, 'fTractionCurveMax', 2.4) * 0.5
  const down = P(p, 'fDownforceModifier', 0)
  for (const seg of LAP) for (let d = 0; d < seg.len; d += step) {
    if (!seg.r) { pts.push(Infinity); continue }
    // Downforce: um pouco mais de aderência quanto mais rápido (aproximação).
    let v = Math.sqrt(muLat * G * seg.r)
    v = Math.sqrt(muLat * (1 + down * 0.002 * v) * G * seg.r)
    pts.push(v)
  }
  const top = topSpeed(p).kmh / 3.6
  const brake = Math.min(P(p, 'fBrakeForce', 1) * 8, P(p, 'fTractionCurveMax', 2.4) * 0.55 * G)
  const n = pts.length
  const v = pts.map((x) => Math.min(x, top))
  // Volta lançada: começa na velocidade limite do fim.
  let cur = v[n - 1]!
  for (let i = 0; i < n; i++) {
    const g = bestGear(p, cur)
    const a = Math.max(0, Math.min(wheelForce(p, g, cur), gripLimit(p, cur)) - drag(p, cur))
    cur = Math.min(v[i]!, Math.sqrt(cur * cur + 2 * a * step))
    v[i] = cur
  }
  for (let k = 0; k < 2; k++) for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i]!, Math.sqrt(v[i + 1]! ** 2 + 2 * brake * step))
  return v.reduce((s, x) => s + step / Math.max(1, x), 0)
}

/** 100–0 km/h (m). */
export function brakeDistance(p: Params): number {
  return braking(p).meters
}

/** Frenagem 100–0: desaceleração = menor entre o que o freio dá (fBrakeForce × 8) e o que o pneu segura. */
export function braking(p: Params): { meters: number; decelG: number; limitedBy: 'brakes' | 'tires' } {
  const brakes = P(p, 'fBrakeForce', 1) * 8
  const tires = P(p, 'fTractionCurveMax', 2.4) * 0.55 * G
  const decel = Math.max(0.1, Math.min(brakes, tires))
  return { meters: (100 / 3.6) ** 2 / (2 * decel), decelG: decel / G, limitedBy: brakes <= tires ? 'brakes' : 'tires' }
}

/** Aderência lateral máxima (G) a uma velocidade: μ lateral de fTractionCurveMax, mais um pouco de downforce. */
export function lateralG(p: Params, kmh = 100): number {
  const mu = P(p, 'fTractionCurveMax', 2.4) * 0.5
  const v = kmh / 3.6
  return mu * (1 + P(p, 'fDownforceModifier', 0) * 0.002 * v)
}

export type Sanity = { level: 'warn' | 'error'; text: string }
/**
 * Combinações críticas (heurística do modelo, não o motor do jogo):
 * patinar na saída, freio que trava, curva de tração invertida, centro de gravidade alto e marcha que não usa o giro.
 */
export function sanityCheck(p: Params, xml = ''): Sanity[] {
  const out: Sanity[] = []
  const grip = gripLimit(p, 1)
  const launch = wheelForce(p, 1, 1)
  if (launch > grip * 1.8) out.push({ level: 'warn', text: `fInitialDriveForce ${P(p, 'fInitialDriveForce', 0).toFixed(2)} para fTractionCurveMax ${P(p, 'fTractionCurveMax', 0).toFixed(2)}: a 1ª marcha tem ${(launch / grip).toFixed(1)}× a força que o pneu segura (patina a saída inteira).` })
  if (P(p, 'fTractionCurveMin', 0) > P(p, 'fTractionCurveMax', 0)) out.push({ level: 'error', text: 'fTractionCurveMin maior que fTractionCurveMax: a curva de tração fica invertida (o carro perde aderência ao escorregar menos).' })
  if (P(p, 'fBrakeForce', 1) * 8 > P(p, 'fTractionCurveMax', 2.4) * 0.55 * G * 1.6) out.push({ level: 'warn', text: `fBrakeForce ${P(p, 'fBrakeForce', 1).toFixed(2)} muito acima da aderência: as rodas travam antes do freio render.` })
  const com = /<vecCentreOfMassOffset[^>]*\bz="(-?[\d.]+)"/.exec(xml)
  const comZ = com ? Number(com[1]) : 0
  if (lateralG(p, 60) > 1.25 && (comZ > 0.05 || P(p, 'fAntiRollBarForce', 1) < 0.3 || P(p, 'fSuspensionRaise', 0) > 0.05)) out.push({ level: 'warn', text: `Aderência lateral alta (${lateralG(p, 60).toFixed(2)} G) com ${comZ > 0.05 ? `centro de massa alto (z ${comZ.toFixed(2)})` : P(p, 'fAntiRollBarForce', 1) < 0.3 ? 'barra estabilizadora fraca' : 'suspensão elevada'}: tende a capotar em curva rápida.` })
  if (topSpeed(p).limitedBy === 'drag' && topSpeed(p).gear < gearsOf(p) - 1) out.push({ level: 'warn', text: `A final chega na ${topSpeed(p).gear}ª de ${gearsOf(p)} marchas: as últimas nunca são usadas (fInitialDriveMaxFlatVel alto ou arrasto alto).` })
  return out
}

export type Summary = { top: ReturnType<typeof topSpeed>; run: Run; lap: number; brake100: number; gears: number }
export function summarize(p: Params): Summary {
  return { top: topSpeed(p), run: fullThrottle(p), lap: lapTime(p), brake100: brakeDistance(p), gears: gearsOf(p) }
}

export const fmtLap = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, '0')}`
