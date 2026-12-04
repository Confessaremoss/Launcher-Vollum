import { UserError } from '../../messages.ts'
import { metaKind } from './armorScript.ts'
import type { Vehicle } from './store'

// handling.meta: leitura, edição campo a campo (preserva o resto do XML) e presets.

export type Field = { key: string; label: string; min: number; max: number; step: number; int?: boolean; unit?: string }
export type Section = { title: string; fields: Field[] }

export const SECTIONS: Section[] = [
  { title: 'Motor & velocidade', fields: [
    { key: 'fInitialDriveMaxFlatVel', label: 'Velocidade máxima', min: 50, max: 500, step: 1 },
    { key: 'fInitialDriveForce', label: 'Aceleração', min: 0.05, max: 2, step: 0.01 },
    { key: 'nInitialDriveGears', label: 'Marchas', min: 1, max: 10, step: 1, int: true },
    { key: 'fDriveInertia', label: 'Inércia do motor', min: 0.1, max: 2, step: 0.01 },
    { key: 'fClutchChangeRateScaleUpShift', label: 'Troca para cima', min: 0.5, max: 10, step: 0.1 },
    { key: 'fClutchChangeRateScaleDownShift', label: 'Troca para baixo', min: 0.5, max: 10, step: 0.1 },
  ] },
  { title: 'Tração & curvas', fields: [
    { key: 'fDriveBiasFront', label: 'Tração (0 tras. · 0,5 AWD · 1 diant.)', min: 0, max: 1, step: 0.05 },
    { key: 'fTractionCurveMax', label: 'Aderência máx.', min: 0.5, max: 4, step: 0.01 },
    { key: 'fTractionCurveMin', label: 'Aderência mín.', min: 0.5, max: 4, step: 0.01 },
    { key: 'fTractionCurveLateral', label: 'Curva lateral', min: 5, max: 35, step: 0.1, unit: '°' },
    { key: 'fLowSpeedTractionLossMult', label: 'Patinar na saída', min: 0, max: 2, step: 0.01 },
    { key: 'fTractionBiasFront', label: 'Aderência dianteira', min: 0.3, max: 0.7, step: 0.01 },
  ] },
  { title: 'Freios, massa & esterço', fields: [
    { key: 'fMass', label: 'Massa', min: 300, max: 15000, step: 10, unit: 'kg' },
    { key: 'fBrakeForce', label: 'Freio', min: 0.1, max: 3, step: 0.01 },
    { key: 'fBrakeBiasFront', label: 'Freio dianteiro', min: 0, max: 1, step: 0.01 },
    { key: 'fHandBrakeForce', label: 'Freio de mão', min: 0.1, max: 3, step: 0.01 },
    { key: 'fSteeringLock', label: 'Esterço', min: 20, max: 70, step: 0.5, unit: '°' },
  ] },
  { title: 'Suspensão & centro de gravidade', fields: [
    { key: 'fSuspensionRaise', label: 'Altura (raise)', min: -0.15, max: 0.3, step: 0.005, unit: 'm' },
    { key: 'fSuspensionForce', label: 'Força', min: 0.5, max: 5, step: 0.05 },
    { key: 'fSuspensionCompDamp', label: 'Compressão', min: 0.5, max: 3, step: 0.05 },
    { key: 'fSuspensionReboundDamp', label: 'Retorno', min: 0.5, max: 3, step: 0.05 },
    { key: 'fSuspensionUpperLimit', label: 'Limite superior', min: 0, max: 0.3, step: 0.005 },
    { key: 'fSuspensionLowerLimit', label: 'Limite inferior', min: -0.3, max: 0, step: 0.005 },
    { key: 'fAntiRollBarForce', label: 'Barra estabilizadora', min: 0, max: 2, step: 0.01 },
  ] },
  { title: 'Dano & resistência', fields: [
    { key: 'fCollisionDamageMult', label: 'Dano de batida', min: 0, max: 3, step: 0.05 },
    { key: 'fWeaponDamageMult', label: 'Dano de tiro', min: 0, max: 3, step: 0.05 },
    { key: 'fDeformationDamageMult', label: 'Deformação', min: 0, max: 3, step: 0.05 },
    { key: 'fEngineDamageMult', label: 'Dano no motor', min: 0, max: 3, step: 0.05 },
  ] },
]

/** Velocidade real aproximada: fInitialDriveMaxFlatVel × 1,32 ≈ km/h no jogo (sem arrasto extra). */
export const kmh = (flatVel: number) => flatVel * 1.32
export const mph = (flatVel: number) => kmh(flatVel) / 1.609344

/** Item CHandlingData mínimo e válido quando o pacote não traz handling.meta. */
export function template(handlingName: string): string {
  const v = (k: string, x: number | string) => `      <${k} value="${x}" />`
  return `<?xml version="1.0" encoding="UTF-8"?>
<CHandlingDataMgr>
  <HandlingData>
    <Item type="CHandlingData">
      <handlingName>${handlingName.toUpperCase()}</handlingName>
${[
    ['fMass', '1500.000000'], ['fInitialDragCoeff', '8.000000'], ['fPercentSubmerged', '85.000000'],
  ].map(([k, x]) => v(k!, x!)).join('\n')}
      <vecCentreOfMassOffset x="0.000000" y="0.000000" z="0.000000" />
      <vecInertiaMultiplier x="1.000000" y="1.000000" z="1.000000" />
${[
    ['fDriveBiasFront', '0.000000'], ['nInitialDriveGears', '6'], ['fInitialDriveForce', '0.320000'], ['fDriveInertia', '1.000000'],
    ['fClutchChangeRateScaleUpShift', '3.000000'], ['fClutchChangeRateScaleDownShift', '3.000000'], ['fInitialDriveMaxFlatVel', '160.000000'],
    ['fBrakeForce', '1.000000'], ['fBrakeBiasFront', '0.600000'], ['fHandBrakeForce', '0.700000'], ['fSteeringLock', '40.000000'],
    ['fTractionCurveMax', '2.500000'], ['fTractionCurveMin', '2.200000'], ['fTractionCurveLateral', '22.500000'],
    ['fTractionSpringDeltaMax', '0.150000'], ['fLowSpeedTractionLossMult', '1.000000'], ['fCamberStiffnesss', '0.000000'],
    ['fTractionBiasFront', '0.480000'], ['fTractionLossMult', '1.000000'], ['fSuspensionForce', '2.200000'],
    ['fSuspensionCompDamp', '1.400000'], ['fSuspensionReboundDamp', '2.200000'], ['fSuspensionUpperLimit', '0.120000'],
    ['fSuspensionLowerLimit', '-0.120000'], ['fSuspensionRaise', '0.000000'], ['fSuspensionBiasFront', '0.500000'],
    ['fAntiRollBarForce', '0.800000'], ['fAntiRollBarBiasFront', '0.500000'], ['fRollCentreHeightFront', '0.300000'],
    ['fRollCentreHeightRear', '0.300000'], ['fCollisionDamageMult', '1.000000'], ['fWeaponDamageMult', '1.000000'],
    ['fDeformationDamageMult', '0.700000'], ['fEngineDamageMult', '1.500000'], ['fPetrolTankVolume', '65.000000'],
    ['fOilVolume', '5.000000'], ['fSeatOffsetDistX', '0.000000'], ['fSeatOffsetDistY', '0.000000'], ['fSeatOffsetDistZ', '0.000000'],
    ['nMonetaryValue', '100000'],
  ].map(([k, x]) => v(k!, x!)).join('\n')}
      <strModelFlags>440010</strModelFlags>
      <strHandlingFlags>0</strHandlingFlags>
      <strDamageFlags>0</strDamageFlags>
      <AIHandling>AVERAGE</AIHandling>
      <SubHandlingData>
        <Item type="NULL" />
        <Item type="NULL" />
        <Item type="NULL" />
      </SubHandlingData>
    </Item>
  </HandlingData>
</CHandlingDataMgr>
`
}

/** handlingName do carro no vehicles.meta (senão o nome do modelo). */
export function handlingNameOf(vehiclesMeta: string | null, model: string): string {
  if (!vehiclesMeta) return model.toUpperCase()
  const doc = new DOMParser().parseFromString(vehiclesMeta, 'application/xml')
  for (const item of Array.from(doc.getElementsByTagName('Item'))) {
    const name = item.getElementsByTagName('modelName')[0]?.textContent?.trim()
    if (name?.toLowerCase() === model.toLowerCase()) return item.getElementsByTagName('handlingName')[0]?.textContent?.trim() || model.toUpperCase()
  }
  return model.toUpperCase()
}

/** Número de .meta: ponto decimal, 6 casas (inteiro sem casas). Valor não finito bloqueia. */
export function formatMetaNumber(value: number, int = false, field = 'valor'): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new UserError(`${field}: valor inválido (${String(value)}). O handling.meta não aceita NaN, Infinity ou vazio.`)
  return int ? String(Math.round(value)) : value.toFixed(6)
}

/** Lê número de .meta. Aceita "1,5" (meta editado à mão no Windows pt-BR); vazio/NaN/Infinity = null. */
export function parseMetaNumber(raw: string | null | undefined): number | null {
  if (raw == null || !raw.trim()) return null
  const n = Number(raw.trim().replace(/^(-?\d+),(\d+)$/, '$1.$2'))
  return Number.isFinite(n) ? n : null
}

export class Handling {
  private doc: Document
  private item: Element
  constructor(xml: string, handlingName: string) {
    this.doc = new DOMParser().parseFromString(xml, 'application/xml')
    if (this.doc.getElementsByTagName('parsererror').length) throw new Error('handling.meta com XML inválido.')
    const items = Array.from(this.doc.getElementsByTagName('Item')).filter((i) => i.getAttribute('type') === 'CHandlingData')
    const item = items.find((i) => i.getElementsByTagName('handlingName')[0]?.textContent?.trim().toLowerCase() === handlingName.toLowerCase()) ?? items[0]
    if (!item) throw new Error('handling.meta sem Item CHandlingData.')
    this.item = item
  }
  get name(): string { return this.item.getElementsByTagName('handlingName')[0]?.textContent?.trim() ?? '' }
  private el(key: string): Element | undefined {
    return Array.from(this.item.children).find((c) => c.tagName === key)
  }
  /** Lê o número (aceita vírgula de meta editado à mão); vazio, NaN ou Infinity = null. */
  get(key: string): number | null {
    return parseMetaNumber(this.el(key)?.getAttribute('value'))
  }
  /** Grava sempre com ponto decimal e 6 casas (1.500000). NaN, Infinity: erro, nunca vai para o arquivo. */
  set(key: string, value: number, int = false) {
    let e = this.el(key)
    if (!e) { e = this.doc.createElement(key); this.item.appendChild(e) }
    e.setAttribute('value', formatMetaNumber(value, int, key))
  }
  vec(key: string): [number, number, number] {
    const e = this.el(key)
    return [Number(e?.getAttribute('x') ?? 0), Number(e?.getAttribute('y') ?? 0), Number(e?.getAttribute('z') ?? 0)]
  }
  setVec(key: string, v: [number, number, number]) {
    let e = this.el(key)
    if (!e) { e = this.doc.createElement(key); this.item.appendChild(e) }
    e.setAttribute('x', formatMetaNumber(v[0], false, `${key}.x`)); e.setAttribute('y', formatMetaNumber(v[1], false, `${key}.y`)); e.setAttribute('z', formatMetaNumber(v[2], false, `${key}.z`))
  }
  /** Só o bloco do carro (para colar no handling.meta do servidor). */
  itemXml(): string { return new XMLSerializer().serializeToString(this.item) }
  xml(): string {
    const s = new XMLSerializer().serializeToString(this.doc)
    return s.startsWith('<?xml') ? s : `<?xml version="1.0" encoding="UTF-8"?>\n${s}`
  }
}

/** Presets: multiplicadores e valores aplicados sobre o handling original do carro. */
export type Preset = { name: string; set?: Record<string, number>; mult?: Record<string, number> }
export const PRESETS: Preset[] = [
  { name: 'Drift', set: { fDriveBiasFront: 0, fTractionCurveLateral: 25, fLowSpeedTractionLossMult: 1.4 }, mult: { fTractionCurveMax: 0.8, fTractionCurveMin: 0.75, fSteeringLock: 1.3, fInitialDriveForce: 1.15 } },
  { name: 'Grip / Pista', set: { fLowSpeedTractionLossMult: 0.6 }, mult: { fTractionCurveMax: 1.15, fTractionCurveMin: 1.15, fSuspensionForce: 1.15, fAntiRollBarForce: 1.3, fBrakeForce: 1.2 } },
  { name: 'Arrancada', set: { fDriveBiasFront: 0, fLowSpeedTractionLossMult: 0.4 }, mult: { fInitialDriveForce: 1.4, fInitialDriveMaxFlatVel: 1.1, fClutchChangeRateScaleUpShift: 1.5 } },
  { name: 'Off-Road', set: { fDriveBiasFront: 0.5, fSuspensionRaise: 0.06 }, mult: { fSuspensionUpperLimit: 1.3, fSuspensionLowerLimit: 1.3, fSuspensionForce: 0.85, fTractionCurveLateral: 1.1 } },
  { name: 'Blindado Pesado', mult: { fMass: 1.6, fCollisionDamageMult: 0.4, fWeaponDamageMult: 0.3, fDeformationDamageMult: 0.4, fEngineDamageMult: 0.5, fInitialDriveForce: 1.2 } },
]

export type HandlingState = { xml: string; original: string; name: string; fromPack: boolean }

/** handling.meta do pacote ou modelo novo com o handlingName real do carro. */
export function initialHandling(v: Vehicle): HandlingState {
  // Pelo conteúdo: pacotes chamam os metas de vários jeitos (vehicles_carro.meta, handling_carro.meta...).
  const of = (kind: string) => v.metas.find((m) => metaKind(m.name, new TextDecoder().decode(m.data)) === kind)
  const meta = of('HANDLING_FILE')
  const vehicles = of('VEHICLE_METADATA_FILE')
  const name = handlingNameOf(vehicles ? new TextDecoder().decode(vehicles.data) : null, v.name)
  const xml = meta ? new TextDecoder().decode(meta.data) : template(name)
  return { xml, original: xml, name, fromPack: !!meta }
}

