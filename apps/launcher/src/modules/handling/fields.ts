// Campos do handling.meta por aba, classes base (valores típicos de carro de série do GTA V, aproximados)
// e faixas de referência por classe.
import type { Params } from './model'

export type Tab = 'engine' | 'aero' | 'grip' | 'brakes' | 'suspension'
export const TABS: Array<[Tab, string]> = [['engine', 'Engine'], ['aero', 'Aero'], ['grip', 'Grip'], ['brakes', 'Brakes'], ['suspension', 'Suspension']]

export type Field = { key: string; label: string; help: string; min: number; max: number; step: number; int?: boolean; unit?: string; inModel?: boolean }

export const FIELDS: Record<Tab, Field[]> = {
  engine: [
    { key: 'fInitialDriveForce', label: 'Drive force', help: 'Força na roda por kg. Mais força = arranca e acelera mais em todas as marchas.', min: 0.05, max: 1.2, step: 0.005, inModel: true },
    { key: 'fInitialDriveMaxFlatVel', label: 'Max flat velocity', help: 'Define o escalonamento: corte na última marcha ≈ 1,32 × este valor em km/h. A final real cai se o arrasto vencer antes.', min: 40, max: 400, step: 1, inModel: true },
    { key: 'nInitialDriveGears', label: 'Gears', help: 'Número de marchas. Mais marchas = relações mais curtas no começo.', min: 1, max: 10, step: 1, int: true, inModel: true },
    { key: 'fDriveInertia', label: 'Drive inertia', help: 'Quão rápido o giro sobe e cai sem carga. Abaixo de 0,5 o motor “afoga”.', min: 0.1, max: 2, step: 0.01 },
    { key: 'fClutchChangeRateScaleUpShift', label: 'Upshift rate', help: 'Velocidade da troca para cima. A troca corta a força por 0,5 / este valor segundos.', min: 0.5, max: 10, step: 0.1, inModel: true },
    { key: 'fClutchChangeRateScaleDownShift', label: 'Downshift rate', help: 'Velocidade da redução.', min: 0.5, max: 10, step: 0.1 },
    { key: 'fDriveBiasFront', label: 'Drive bias front', help: '0 = traseira, 0,5 = 4x4 equilibrado, 1 = dianteira. Traseira patina mais na saída.', min: 0, max: 1, step: 0.01, inModel: true },
    { key: 'fMass', label: 'Mass', help: 'Massa em kg. No GTA a força já é por kg: muda batidas e empurrões, não a aceleração.', min: 300, max: 15000, step: 10, unit: 'kg' },
  ],
  aero: [
    { key: 'fInitialDragCoeff', label: 'Drag coefficient', help: 'Arrasto do ar (× 0,0001 × v²). Mais arrasto = final menor e menos fôlego em alta.', min: 0, max: 30, step: 0.1, inModel: true },
    { key: 'fDownforceModifier', label: 'Downforce modifier', help: 'Pressão aerodinâmica: um pouco mais de aderência em curva rápida.', min: 0, max: 100, step: 0.5, inModel: true },
    { key: 'fPercentSubmerged', label: 'Percent submerged', help: 'Quanto do carro afunda antes de boiar/afogar na água (%).', min: 10, max: 100, step: 1, unit: '%' },
  ],
  grip: [
    { key: 'fTractionCurveMax', label: 'Traction max', help: 'Aderência máxima (curva e arrancada). Limita a aceleração e a velocidade de curva.', min: 0.5, max: 4, step: 0.01, inModel: true },
    { key: 'fTractionCurveMin', label: 'Traction min', help: 'Aderência depois de escorregar. Muito abaixo do máximo = carro arisco.', min: 0.5, max: 4, step: 0.01 },
    { key: 'fTractionCurveLateral', label: 'Traction lateral', help: 'Ângulo (graus) em que a aderência lateral chega ao pico.', min: 5, max: 35, step: 0.1, unit: '°' },
    { key: 'fTractionBiasFront', label: 'Traction bias front', help: 'Divisão da aderência: acima de 0,5 sai de frente, abaixo sai de traseira.', min: 0.3, max: 0.7, step: 0.01 },
    { key: 'fLowSpeedTractionLossMult', label: 'Low speed traction loss', help: 'Patinar na saída em baixa (tração traseira). 0 = não patina.', min: 0, max: 2, step: 0.01, inModel: true },
    { key: 'fTractionLossMult', label: 'Traction loss mult', help: 'Perda de aderência fora do asfalto.', min: 0, max: 2, step: 0.01 },
    { key: 'fSteeringLock', label: 'Steering lock', help: 'Esterço máximo das rodas (graus).', min: 20, max: 70, step: 0.5, unit: '°' },
  ],
  brakes: [
    { key: 'fBrakeForce', label: 'Brake force', help: 'Força do freio (≈ 8 m/s² por 1,0, limitado pela aderência).', min: 0.1, max: 3, step: 0.01, inModel: true },
    { key: 'fBrakeBiasFront', label: 'Brake bias front', help: 'Divisão do freio: abaixo de 0,4 a traseira trava e o carro roda.', min: 0, max: 1, step: 0.01 },
    { key: 'fHandBrakeForce', label: 'Handbrake force', help: 'Força do freio de mão (drift, curva fechada).', min: 0.1, max: 3, step: 0.01 },
  ],
  suspension: [
    { key: 'fSuspensionForce', label: 'Suspension force', help: 'Mola: mais alto = mais duro, menos rolagem.', min: 0.5, max: 5, step: 0.05 },
    { key: 'fSuspensionCompDamp', label: 'Compression damping', help: 'Amortecimento ao comprimir.', min: 0.5, max: 3, step: 0.05 },
    { key: 'fSuspensionReboundDamp', label: 'Rebound damping', help: 'Amortecimento ao estender.', min: 0.5, max: 3, step: 0.05 },
    { key: 'fSuspensionUpperLimit', label: 'Upper limit', help: 'Curso para cima (m).', min: 0, max: 0.3, step: 0.005, unit: 'm' },
    { key: 'fSuspensionLowerLimit', label: 'Lower limit', help: 'Curso para baixo (m).', min: -0.3, max: 0, step: 0.005, unit: 'm' },
    { key: 'fSuspensionRaise', label: 'Raise', help: 'Altura estática do carro (m).', min: -0.15, max: 0.3, step: 0.005, unit: 'm' },
    { key: 'fSuspensionBiasFront', label: 'Suspension bias front', help: 'Divisão da força da mola entre os eixos.', min: 0, max: 1, step: 0.01 },
    { key: 'fAntiRollBarForce', label: 'Anti-roll bar', help: 'Barra estabilizadora: menos rolagem em curva.', min: 0, max: 2, step: 0.01 },
  ],
}

export type ClassId = 'sport' | 'super' | 'muscle' | 'offroad' | 'sedan'
export const CLASSES: Array<{ id: ClassId; label: string; base: Params; range: Record<string, [number, number]> }> = [
  { id: 'sport', label: 'SPORT', base: { fMass: 1400, fInitialDriveForce: 0.28, fInitialDriveMaxFlatVel: 148, nInitialDriveGears: 5, fDriveInertia: 1, fClutchChangeRateScaleUpShift: 3, fClutchChangeRateScaleDownShift: 3, fDriveBiasFront: 0.2, fInitialDragCoeff: 8, fDownforceModifier: 0, fTractionCurveMax: 2.45, fTractionCurveMin: 2.2, fTractionCurveLateral: 22.5, fTractionBiasFront: 0.48, fLowSpeedTractionLossMult: 1, fBrakeForce: 0.9, fBrakeBiasFront: 0.6, fHandBrakeForce: 0.7, fSteeringLock: 40, fSuspensionForce: 2.4, fAntiRollBarForce: 0.8 },
    range: { fInitialDriveForce: [0.22, 0.45], fInitialDriveMaxFlatVel: [135, 165], fInitialDragCoeff: [6, 10], fTractionCurveMax: [2.2, 2.7], fBrakeForce: [0.7, 1.1], nInitialDriveGears: [5, 6] } },
  { id: 'super', label: 'SUPER', base: { fMass: 1300, fInitialDriveForce: 0.36, fInitialDriveMaxFlatVel: 160, nInitialDriveGears: 6, fDriveInertia: 1, fClutchChangeRateScaleUpShift: 4, fClutchChangeRateScaleDownShift: 4, fDriveBiasFront: 0.4, fInitialDragCoeff: 9, fDownforceModifier: 0, fTractionCurveMax: 2.6, fTractionCurveMin: 2.4, fTractionCurveLateral: 22.5, fTractionBiasFront: 0.48, fLowSpeedTractionLossMult: 0.8, fBrakeForce: 1.1, fBrakeBiasFront: 0.6, fHandBrakeForce: 0.7, fSteeringLock: 40, fSuspensionForce: 2.8, fAntiRollBarForce: 1 },
    range: { fInitialDriveForce: [0.3, 0.5], fInitialDriveMaxFlatVel: [150, 175], fInitialDragCoeff: [7, 11], fTractionCurveMax: [2.5, 2.9], fBrakeForce: [1, 1.4], nInitialDriveGears: [6, 7] } },
  { id: 'muscle', label: 'MUSCLE', base: { fMass: 1600, fInitialDriveForce: 0.32, fInitialDriveMaxFlatVel: 150, nInitialDriveGears: 5, fDriveInertia: 1, fClutchChangeRateScaleUpShift: 2.5, fClutchChangeRateScaleDownShift: 2.5, fDriveBiasFront: 0, fInitialDragCoeff: 10, fDownforceModifier: 0, fTractionCurveMax: 2.25, fTractionCurveMin: 1.95, fTractionCurveLateral: 22.5, fTractionBiasFront: 0.48, fLowSpeedTractionLossMult: 1.5, fBrakeForce: 0.7, fBrakeBiasFront: 0.65, fHandBrakeForce: 0.7, fSteeringLock: 40, fSuspensionForce: 2, fAntiRollBarForce: 0.6 },
    range: { fInitialDriveForce: [0.25, 0.4], fInitialDriveMaxFlatVel: [135, 155], fInitialDragCoeff: [8, 12], fTractionCurveMax: [2, 2.4], fBrakeForce: [0.5, 0.9], nInitialDriveGears: [4, 5] } },
  { id: 'offroad', label: 'OFFROAD', base: { fMass: 2000, fInitialDriveForce: 0.25, fInitialDriveMaxFlatVel: 135, nInitialDriveGears: 5, fDriveInertia: 1, fClutchChangeRateScaleUpShift: 2, fClutchChangeRateScaleDownShift: 2, fDriveBiasFront: 0.5, fInitialDragCoeff: 10.5, fDownforceModifier: 0, fTractionCurveMax: 1.9, fTractionCurveMin: 1.75, fTractionCurveLateral: 22, fTractionBiasFront: 0.5, fLowSpeedTractionLossMult: 0.5, fBrakeForce: 0.6, fBrakeBiasFront: 0.6, fHandBrakeForce: 0.7, fSteeringLock: 40, fSuspensionForce: 1.8, fSuspensionRaise: 0.05, fAntiRollBarForce: 0.5 },
    range: { fInitialDriveForce: [0.18, 0.3], fInitialDriveMaxFlatVel: [120, 145], fInitialDragCoeff: [9, 13], fTractionCurveMax: [1.6, 2.1], fBrakeForce: [0.4, 0.8], nInitialDriveGears: [4, 6] } },
  { id: 'sedan', label: 'SEDAN', base: { fMass: 1600, fInitialDriveForce: 0.2, fInitialDriveMaxFlatVel: 140, nInitialDriveGears: 5, fDriveInertia: 1, fClutchChangeRateScaleUpShift: 2.5, fClutchChangeRateScaleDownShift: 2.5, fDriveBiasFront: 0, fInitialDragCoeff: 9, fDownforceModifier: 0, fTractionCurveMax: 2.1, fTractionCurveMin: 1.9, fTractionCurveLateral: 22.5, fTractionBiasFront: 0.48, fLowSpeedTractionLossMult: 1, fBrakeForce: 0.5, fBrakeBiasFront: 0.65, fHandBrakeForce: 0.6, fSteeringLock: 40, fSuspensionForce: 2, fAntiRollBarForce: 0.6 },
    range: { fInitialDriveForce: [0.14, 0.26], fInitialDriveMaxFlatVel: [125, 150], fInitialDragCoeff: [7, 11], fTractionCurveMax: [1.9, 2.3], fBrakeForce: [0.4, 0.7], nInitialDriveGears: [4, 5] } },
]

/** "Fully upgraded" aproximado: motor +20%, transmissão, freios e turbo (≈ +10% de força). */
export function upgraded(p: Params): Params {
  return {
    ...p,
    fInitialDriveForce: (p.fInitialDriveForce ?? 0.3) * 1.2 * 1.1,
    fClutchChangeRateScaleUpShift: (p.fClutchChangeRateScaleUpShift ?? 3) * 1.6,
    fClutchChangeRateScaleDownShift: (p.fClutchChangeRateScaleDownShift ?? 3) * 1.6,
    fBrakeForce: (p.fBrakeForce ?? 1) * 1.2,
  }
}
