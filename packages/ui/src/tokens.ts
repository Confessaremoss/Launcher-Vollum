/**
 * Identidade do VELLUM: preto 60%, bordô 25%, bege 15% (+ um neutro só para texto corrido),
 * variando apenas a opacidade. Fonte única para o site e o Launcher.
 */
export const colors = {
  black: '#000000',
  wine: '#800020',
  champagne: '#ECD3B5',
  silver: '#E9E9E9',
} as const

export type ColorName = keyof typeof colors

/** Cor da paleta com opacidade, em sintaxe CSS moderna: `rgb(r g b / a)`. */
export function alpha(name: ColorName, opacity: number): string {
  if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1) {
    throw new RangeError(`opacidade fora de [0,1]: ${opacity}`)
  }
  const hex = colors[name].slice(1)
  const r = Number.parseInt(hex.slice(0, 2), 16)
  const g = Number.parseInt(hex.slice(2, 4), 16)
  const b = Number.parseInt(hex.slice(4, 6), 16)
  return `rgb(${r} ${g} ${b} / ${opacity})`
}
