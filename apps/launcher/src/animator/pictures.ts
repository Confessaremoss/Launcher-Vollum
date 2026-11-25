// Imagens prontas dos efeitos "Imagens flutuantes", desenhadas em vetor no canvas (sem emoji, sem arquivo externo).

type Draw = (g: CanvasRenderingContext2D) => void

const S = 128

function star(g: CanvasRenderingContext2D, points: number, outer: number, inner: number) {
  g.beginPath()
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2
    g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r)
  }
  g.closePath()
}

const heartPath = (g: CanvasRenderingContext2D) => {
  g.beginPath()
  g.moveTo(64, 108)
  g.bezierCurveTo(18, 78, 14, 44, 38, 30)
  g.bezierCurveTo(52, 22, 62, 32, 64, 42)
  g.bezierCurveTo(66, 32, 76, 22, 90, 30)
  g.bezierCurveTo(114, 44, 110, 78, 64, 108)
  g.closePath()
}

const DRAW: Record<string, Draw> = {
  heart: (g) => { heartPath(g); g.fillStyle = '#e0123a'; g.fill() },
  'heart-outline': (g) => { heartPath(g); g.lineWidth = 9; g.strokeStyle = '#ffffff'; g.stroke() },
  star: (g) => { star(g, 5, 52, 22); g.fillStyle = '#ffd23f'; g.fill() },
  spark: (g) => { star(g, 4, 58, 10); g.fillStyle = '#ffffff'; g.fill() },
  burst: (g) => { star(g, 10, 56, 30); g.fillStyle = '#ff7a1a'; g.fill(); star(g, 10, 34, 18); g.fillStyle = '#ffd23f'; g.fill() },
  diamond: (g) => { g.beginPath(); g.moveTo(64, 10); g.lineTo(108, 64); g.lineTo(64, 118); g.lineTo(20, 64); g.closePath(); g.fillStyle = '#e0123a'; g.fill() },
  spade: (g) => {
    g.fillStyle = '#ffffff'
    g.beginPath(); g.moveTo(64, 12); g.bezierCurveTo(100, 46, 118, 70, 96, 88); g.bezierCurveTo(82, 98, 70, 90, 66, 82)
    g.lineTo(76, 116); g.lineTo(52, 116); g.lineTo(62, 82); g.bezierCurveTo(58, 90, 46, 98, 32, 88); g.bezierCurveTo(10, 70, 28, 46, 64, 12); g.fill()
  },
  club: (g) => {
    g.fillStyle = '#ffffff'
    for (const [x, y] of [[64, 38], [40, 72], [88, 72]] as const) { g.beginPath(); g.arc(x, y, 22, 0, Math.PI * 2); g.fill() }
    g.beginPath(); g.moveTo(58, 70); g.lineTo(52, 116); g.lineTo(76, 116); g.lineTo(70, 70); g.fill()
  },
  card: (g) => {
    g.fillStyle = '#f4efe6'; g.strokeStyle = '#800020'; g.lineWidth = 4
    g.beginPath(); g.roundRect(30, 14, 68, 100, 8); g.fill(); g.stroke()
    g.save(); g.translate(64, 64); g.scale(0.42, 0.42); g.translate(-64, -64); heartPath(g); g.fillStyle = '#c8102e'; g.fill(); g.restore()
    g.fillStyle = '#c8102e'; g.font = 'bold 18px "Segoe UI", sans-serif'; g.fillText('A', 36, 34)
  },
  coin: (g) => {
    g.fillStyle = '#d4a017'; g.beginPath(); g.arc(64, 64, 48, 0, Math.PI * 2); g.fill()
    g.strokeStyle = '#ffe08a'; g.lineWidth = 6; g.beginPath(); g.arc(64, 64, 38, 0, Math.PI * 2); g.stroke()
    g.fillStyle = '#ffe08a'; g.font = 'bold 44px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 64, 66)
  },
  bill: (g) => {
    g.fillStyle = '#2f8f4e'; g.beginPath(); g.roundRect(10, 36, 108, 56, 6); g.fill()
    g.strokeStyle = '#a6e3b5'; g.lineWidth = 3; g.strokeRect(18, 44, 92, 40)
    g.fillStyle = '#a6e3b5'; g.beginPath(); g.arc(64, 64, 14, 0, Math.PI * 2); g.fill()
  },
  skull: (g) => {
    g.fillStyle = '#f4efe6'
    g.beginPath(); g.arc(64, 54, 38, Math.PI, 0); g.lineTo(102, 70); g.lineTo(84, 84); g.lineTo(84, 104); g.lineTo(44, 104); g.lineTo(44, 84); g.lineTo(26, 70); g.closePath(); g.fill()
    g.fillStyle = '#000'
    for (const x of [48, 80]) { g.beginPath(); g.arc(x, 62, 11, 0, Math.PI * 2); g.fill() }
    g.beginPath(); g.moveTo(64, 74); g.lineTo(58, 86); g.lineTo(70, 86); g.closePath(); g.fill()
  },
  bolt: (g) => { g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(74, 8); g.lineTo(30, 72); g.lineTo(60, 72); g.lineTo(50, 120); g.lineTo(98, 52); g.lineTo(68, 52); g.closePath(); g.fill() },
  flame: (g) => {
    g.fillStyle = '#ff5a1f'
    g.beginPath(); g.moveTo(64, 10); g.bezierCurveTo(98, 46, 104, 78, 88, 100); g.bezierCurveTo(78, 114, 50, 114, 40, 100); g.bezierCurveTo(24, 78, 34, 56, 50, 44); g.bezierCurveTo(50, 62, 58, 68, 62, 66); g.bezierCurveTo(56, 44, 60, 26, 64, 10); g.fill()
    g.fillStyle = '#ffd23f'; g.beginPath(); g.ellipse(64, 94, 14, 18, 0, 0, Math.PI * 2); g.fill()
  },
  snow: (g) => {
    g.strokeStyle = '#cfeeff'; g.lineWidth = 7; g.lineCap = 'round'
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const ex = 64 + Math.cos(a) * 50; const ey = 64 + Math.sin(a) * 50
      g.beginPath(); g.moveTo(64, 64); g.lineTo(ex, ey); g.stroke()
      const mx = 64 + Math.cos(a) * 30; const my = 64 + Math.sin(a) * 30
      for (const d of [-0.6, 0.6]) { g.beginPath(); g.moveTo(mx, my); g.lineTo(mx + Math.cos(a + d) * 14, my + Math.sin(a + d) * 14); g.stroke() }
    }
  },
  crown: (g) => {
    g.fillStyle = '#d4a017'
    g.beginPath(); g.moveTo(16, 96); g.lineTo(22, 40); g.lineTo(46, 66); g.lineTo(64, 30); g.lineTo(82, 66); g.lineTo(106, 40); g.lineTo(112, 96); g.closePath(); g.fill()
    g.fillStyle = '#800020'; for (const x of [40, 64, 88]) { g.beginPath(); g.arc(x, 84, 6, 0, Math.PI * 2); g.fill() }
  },
  ring: (g) => { g.strokeStyle = '#ECD3B5'; g.lineWidth = 10; g.beginPath(); g.arc(64, 64, 44, 0, Math.PI * 2); g.stroke() },
  ha: (g) => {
    g.font = 'bold 64px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.shadowColor = '#7CFF3A'; g.shadowBlur = 16; g.fillStyle = '#7CFF3A'; g.fillText('HA', 64, 68)
  },
}

export const PICTURES: Array<{ id: string; label: string }> = [
  { id: 'heart', label: 'Coração' },
  { id: 'heart-outline', label: 'Coração vazado' },
  { id: 'card', label: 'Carta' },
  { id: 'spade', label: 'Espadas' },
  { id: 'club', label: 'Paus' },
  { id: 'diamond', label: 'Ouros' },
  { id: 'star', label: 'Estrela' },
  { id: 'spark', label: 'Brilho' },
  { id: 'burst', label: 'Explosão' },
  { id: 'bolt', label: 'Raio' },
  { id: 'flame', label: 'Chama' },
  { id: 'snow', label: 'Floco de neve' },
  { id: 'skull', label: 'Caveira' },
  { id: 'crown', label: 'Coroa' },
  { id: 'coin', label: 'Moeda' },
  { id: 'bill', label: 'Nota' },
  { id: 'ring', label: 'Anel' },
  { id: 'ha', label: 'HA' },
]

const cache = new Map<string, HTMLCanvasElement>()

/** Canvas 128×128 com a imagem escolhida (vetor pronto ou PNG enviado pela pessoa). */
export function pictureCanvas(id: string, customImage: HTMLImageElement | null): HTMLCanvasElement {
  const key = customImage ? `custom:${customImage.src.length}:${customImage.src.slice(-32)}` : id
  const hit = cache.get(key)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const g = c.getContext('2d')!
  if (customImage) {
    const s = Math.min(S / customImage.width, S / customImage.height)
    const w = customImage.width * s
    const h = customImage.height * s
    g.drawImage(customImage, (S - w) / 2, (S - h) / 2, w, h)
  } else {
    ;(DRAW[id] ?? DRAW.heart!)(g)
  }
  cache.set(key, c)
  return c
}

/** Miniatura (data URL) para os botões e a lista de efeitos. */
export function pictureThumb(id: string): string {
  return pictureCanvas(id, null).toDataURL('image/png')
}
