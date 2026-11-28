// Nomes de arquivo das roupas do GTA V / FiveM.
// Base: jbib_000_u.ydd, jbib_diff_000_a_uni.ytd. Stream add-on: mp_m_freemode_01^jbib_000_u.ydd.
// Props: p_head_000.ydd, p_head_diff_000_a.ytd.

export type Gender = 'mp_m_freemode_01' | 'mp_f_freemode_01'
export const GENDERS: Array<[Gender, string]> = [['mp_m_freemode_01', 'Masculino'], ['mp_f_freemode_01', 'Feminino']]

export const COMPONENTS = ['head', 'berd', 'hair', 'uppr', 'lowr', 'hand', 'feet', 'teef', 'accs', 'task', 'decl', 'jbib'] as const
export const PROPS = ['p_head', 'p_eyes', 'p_ears', 'p_mouth', 'p_lhand', 'p_rhand', 'p_lwrist', 'p_rwrist', 'p_hip', 'p_lfoot', 'p_rfoot'] as const
export type Slot = (typeof COMPONENTS)[number] | (typeof PROPS)[number]

export const SLOT_LABEL: Record<Slot, string> = {
  head: 'Cabeça', berd: 'Máscara / barba', hair: 'Cabelo', uppr: 'Torso (braços)', lowr: 'Calça', hand: 'Mãos / bolsa',
  feet: 'Sapato', teef: 'Pescoço / acessório', accs: 'Camiseta (accs)', task: 'Colete', decl: 'Decal', jbib: 'Jaqueta / top',
  p_head: 'Chapéu', p_eyes: 'Óculos', p_ears: 'Brinco', p_mouth: 'Boca', p_lhand: 'Mão esq.', p_rhand: 'Mão dir.',
  p_lwrist: 'Relógio', p_rwrist: 'Pulseira', p_hip: 'Quadril', p_lfoot: 'Pé esq.', p_rfoot: 'Pé dir.',
}

export const isProp = (s: Slot) => s.startsWith('p_')

export type ParsedName = { slot: Slot; drawable: number; texture: number | null; kind: 'ydd' | 'ytd'; gender: Gender | null }

const SLOTS = new Set<string>([...COMPONENTS, ...PROPS])

/** Lê o nome de arquivo de uma peça (base do jogo ou stream de add-on). null se não for roupa. */
export function parseClothName(fileName: string): ParsedName | null {
  let name = fileName.toLowerCase().split(/[\\/]/).pop() ?? ''
  let gender: Gender | null = null
  const caret = name.indexOf('^')
  if (caret > 0) {
    const g = name.slice(0, caret)
    if (g.startsWith('mp_m_freemode_01')) gender = 'mp_m_freemode_01'
    else if (g.startsWith('mp_f_freemode_01')) gender = 'mp_f_freemode_01'
    name = name.slice(caret + 1)
  }
  const m = /^(p_[a-z]+|[a-z]{4})_(?:diff_)?(\d{3})(?:_([a-z]))?(?:_[a-z]+)?\.(ydd|ytd)$/.exec(name)
  if (!m || !SLOTS.has(m[1]!)) return null
  const kind = m[4] as 'ydd' | 'ytd'
  const letter = m[3]
  return {
    slot: m[1] as Slot,
    drawable: Number(m[2]),
    texture: kind === 'ytd' && letter ? letter.charCodeAt(0) - 97 : null,
    kind,
    gender,
  }
}

export const pad3 = (n: number) => String(n).padStart(3, '0')
export const letter = (n: number) => String.fromCharCode(97 + n)

/** Nome no stream/ do add-on (padrão FiveM: <ped>_<colecao>^<slot>_<000>_u.ydd). */
export function addonStreamName(gender: Gender, collection: string, slot: Slot, drawable: number, texture?: number): string {
  const prefix = `${gender}_${collection}^`
  if (isProp(slot)) return texture === undefined ? `${prefix}${slot}_${pad3(drawable)}.ydd` : `${prefix}${slot}_diff_${pad3(drawable)}_${letter(texture)}.ytd`
  return texture === undefined ? `${prefix}${slot}_${pad3(drawable)}_u.ydd` : `${prefix}${slot}_diff_${pad3(drawable)}_${letter(texture)}_uni.ytd`
}

/** Prefixo da coleção: só letras minúsculas e números, começando por letra. */
export function validCollection(name: string): boolean {
  return /^[a-z][a-z0-9]{1,31}$/.test(name)
}
