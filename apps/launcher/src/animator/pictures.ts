// Imagens prontas dos efeitos "Imagens flutuantes", desenhadas em canvas (sem arquivos externos).

export const PICTURES: Array<{ id: string; label: string; glyph: string }> = [
  { id: 'card', label: 'Carta', glyph: '🂡' },
  { id: 'heart-card', label: 'Carta de copas', glyph: '🂱' },
  { id: 'spade', label: 'Espadas', glyph: '♠️' },
  { id: 'mask', label: 'Máscara', glyph: '🎭' },
  { id: 'pumpkin', label: 'Abóbora', glyph: '🎃' },
  { id: 'ghost', label: 'Fantasma', glyph: '👻' },
  { id: 'skull', label: 'Caveira', glyph: '💀' },
  { id: 'snow', label: 'Floco de neve', glyph: '❄️' },
  { id: 'heart', label: 'Coração', glyph: '❤️' },
  { id: 'money', label: 'Dinheiro', glyph: '💵' },
  { id: 'star', label: 'Estrela', glyph: '⭐' },
  { id: 'boom', label: 'Explosão', glyph: '💥' },
  { id: 'sparkle', label: 'Brilho', glyph: '✨' },
  { id: 'ha', label: 'HA', glyph: 'HA' },
  { id: 'cookie', label: 'Biscoito', glyph: '🍪' },
  { id: 'fire', label: 'Fogo', glyph: '🔥' },
]

const cache = new Map<string, HTMLCanvasElement>()

/** Canvas 128×128 com a imagem escolhida (glifo ou PNG enviado pela pessoa). */
export function pictureCanvas(id: string, customImage: HTMLImageElement | null): HTMLCanvasElement {
  const key = customImage ? `custom:${customImage.src.length}:${customImage.src.slice(-32)}` : id
  const hit = cache.get(key)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const g = c.getContext('2d')!
  if (customImage) {
    const s = Math.min(128 / customImage.width, 128 / customImage.height)
    const w = customImage.width * s
    const h = customImage.height * s
    g.drawImage(customImage, (128 - w) / 2, (128 - h) / 2, w, h)
  } else {
    const p = PICTURES.find((x) => x.id === id) ?? PICTURES[0]!
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    if (p.glyph === 'HA') {
      g.font = 'bold 72px "Segoe UI", sans-serif'
      g.fillStyle = '#7CFF3A'
      g.shadowColor = '#7CFF3A'
      g.shadowBlur = 16
    } else {
      g.font = '96px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'
    }
    g.fillText(p.glyph, 64, 70)
  }
  cache.set(key, c)
  return c
}

export function glyphOf(id: string): string {
  return (PICTURES.find((x) => x.id === id) ?? PICTURES[0]!).glyph
}
