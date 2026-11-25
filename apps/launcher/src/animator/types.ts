// Modelo do projeto do Gun Animator (o que é salvo no arquivo .vellum).
// Spec: docs/superpowers/specs/2026-11-25-gun-animator-referencia-blacksite.md

export type Axis = 'x' | 'y' | 'z'
export type Vec3 = [number, number, number]

export const LOOP_MOTIONS = ['spin', 'counter-spin', 'rock', 'bob', 'hover', 'shuttle', 'orbit', 'wobble', 'flip', 'tick'] as const
export type MotionKind = (typeof LOOP_MOTIONS)[number]

export const MOTION_LABEL: Record<MotionKind, { name: string; hint: string }> = {
  spin: { name: 'Girar', hint: 'Rotação constante no eixo' },
  'counter-spin': { name: 'Girar ao contrário', hint: 'Igual ao girar, no sentido oposto' },
  rock: { name: 'Balançar', hint: 'Vai e volta como um pêndulo' },
  bob: { name: 'Flutuar', hint: 'Sobe e desce suave' },
  hover: { name: 'Pairar', hint: 'Flutua devagar com leve inclinação' },
  shuttle: { name: 'Vaivém', hint: 'Desliza para frente e para trás' },
  orbit: { name: 'Órbita', hint: 'Circula em volta do pivô' },
  wobble: { name: 'Tremer', hint: 'Treme em dois eixos' },
  flip: { name: 'Virar', hint: 'Dá meia-volta e espera' },
  tick: { name: 'Tick', hint: 'Gira aos cliques, como um ponteiro' },
}

export type Plays = 'always' | 'fire' | 'reload'

export type Motion = {
  id: string
  kind: MotionKind
  axis: Axis
  flip: boolean
  /** °/s para girar; ciclos/s para os demais. */
  speed: number
  /** Graus (rotação) ou metros (deslocamento). */
  amount: number
  plays: Plays
}

export type PivotPreset = 'centre' | 'top' | 'bottom' | 'front' | 'back' | 'custom'

export type PartConfig = {
  /** Nome da malha no modelo. */
  mesh: string
  pivotPreset: PivotPreset
  /** Pivô em coordenadas locais da arma (usado quando pivotPreset = custom). */
  pivot: Vec3
  motions: Motion[]
  glow: { color: string; intensity: number } | null
}

export type EffectKind = 'pictures' | 'trail' | 'tracers'

export type Anchor = { kind: 'gun' } | { kind: 'part'; mesh: string } | { kind: 'point'; at: Vec3 }

export type PicturesEffect = {
  id: string
  kind: 'pictures'
  name: string
  color: string
  anchor: Anchor
  picture: string
  customImage: string | null
  movement: 'circle' | 'burst'
  count: number
  size: number
  distance: number
  circleSpeed: number
  spin: number
  wobble: number
  flicker: number
  opacity: number
  spread: number
  lifetime: number
  gravity: number
}

export type TrailEffect = {
  id: string
  kind: 'trail'
  name: string
  colors: string[]
  anchor: Anchor
  width: number
  length: number
}

export type TracersEffect = {
  id: string
  kind: 'tracers'
  name: string
  colors: string[]
  anchor: Anchor
  width: number
  range: number
  bulletSpeed: number
  tail: number
}

export type Effect = PicturesEffect | TrailEffect | TracersEffect

export type WeaponConfig = {
  displayName: string
  code: string
  basedOn: string
  damage: number
  headshot: number
  impactForce: number
  penetration: number
  fireRate: number
  fullAuto: boolean
  magazine: number
  reloadSpeed: number
  maxRange: number
  falloffStart: number
  falloffEnd: number
  falloffLeft: number
  spread: number
  recoil: number
  ammo: string
  sound: string
  /** Eixo para onde o cano aponta no modelo (usado pelos traçantes e pelo recuo). */
  barrel: Axis
  barrelFlip: boolean
}

export type Project = {
  version: 1
  model: string | null
  parts: PartConfig[]
  effects: Effect[]
  weapon: WeaponConfig
}

export const BASE_WEAPONS = [
  'Pistol',
  'Combat Pistol',
  'Pistol .50',
  'SMG',
  'Micro SMG',
  'Assault Rifle',
  'Carbine Rifle',
  'Special Carbine',
  'Pump Shotgun',
  'Sniper Rifle',
] as const

export function newProject(): Project {
  return {
    version: 1,
    model: null,
    parts: [],
    effects: [],
    weapon: {
      displayName: 'Minha arma',
      code: 'WEAPON_MINHAARMA',
      basedOn: 'Carbine Rifle',
      damage: 32,
      headshot: 1.8,
      impactForce: 75,
      penetration: 0.1,
      fireRate: 10,
      fullAuto: true,
      magazine: 30,
      reloadSpeed: 1,
      maxRange: 120,
      falloffStart: 47.5,
      falloffEnd: 120,
      falloffLeft: 0.3,
      spread: 3,
      recoil: 0.33,
      ammo: 'Rifle',
      sound: 'Carbine Rifle',
      barrel: 'x',
      barrelFlip: false,
    },
  }
}

export const uid = () => Math.random().toString(36).slice(2, 10)

export function newMotion(kind: MotionKind): Motion {
  const rotation = kind === 'spin' || kind === 'counter-spin'
  return { id: uid(), kind, axis: 'x', flip: false, speed: rotation ? 90 : 0.5, amount: kind === 'tick' ? 30 : kind === 'bob' || kind === 'hover' || kind === 'shuttle' || kind === 'orbit' ? 0.02 : 15, plays: 'always' }
}

export function newEffect(kind: EffectKind): Effect {
  if (kind === 'pictures')
    return {
      id: uid(), kind, name: 'Imagens flutuantes', color: '#ffffff', anchor: { kind: 'gun' }, picture: 'heart', customImage: null,
      movement: 'circle', count: 4, size: 0.06, distance: 0.19, circleSpeed: 40, spin: 15, wobble: 0.5, flicker: 0, opacity: 1,
      spread: 0.25, lifetime: 2.5, gravity: 0,
    }
  if (kind === 'trail') return { id: uid(), kind, name: 'Rastro de luz', colors: ['#ECD3B5', '#800020'], anchor: { kind: 'gun' }, width: 0.012, length: 0.6 }
  return { id: uid(), kind, name: 'Traçantes', colors: ['#800020', '#ECD3B5'], anchor: { kind: 'gun' }, width: 0.012, range: 300, bulletSpeed: 60, tail: 4 }
}
