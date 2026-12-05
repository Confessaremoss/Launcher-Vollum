// Exporta a malha de uma prévia (glb) como .obj + .mtl e desenha o layout UV em PNG transparente.
import * as THREE from 'three'
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js'
import { wrapUvTriangles } from '../../modules/vehicle/textureSources'

export function toObj(root: THREE.Object3D, baseName: string): { obj: string; mtl: string } {
  const materials = new Set<string>()
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material
    for (const mat of Array.isArray(m) ? m : m ? [m] : []) materials.add(mat.name || 'material')
  })
  const obj = `mtllib ${baseName}.mtl\n` + new OBJExporter().parse(root)
  const mtl = [...materials]
    .map((name) => `newmtl ${name}\nKd 1.000 1.000 1.000\nKa 0.000 0.000 0.000\nKs 0.000 0.000 0.000\nd 1.0\nillum 1\nmap_Kd ${baseName}_diff.png\n`)
    .join('\n')
  return { obj, mtl: mtl || `newmtl material\nKd 1 1 1\nmap_Kd ${baseName}_diff.png\n` }
}

/** Triângulos UV (0..1) de todas as malhas, com V para baixo como no Photoshop (o glb do sidecar já vem assim). UV repetido fora de 0–1 volta para o quadrado por triângulo. */
export function uvTriangles(root: THREE.Object3D): Float32Array[] {
  const out: Float32Array[] = []
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined
    const uv = g?.getAttribute('uv')
    if (!g || !uv) return
    const index = g.getIndex()
    const count = index ? index.count : uv.count
    const tris = new Float32Array(count * 2)
    for (let i = 0; i < count; i++) {
      const v = index ? index.getX(i) : i
      tris[i * 2] = uv.getX(v)
      tris[i * 2 + 1] = uv.getY(v)
    }
    out.push(wrapUvTriangles(tris))
  })
  return out
}

/** Desenha o wireframe UV. Faces em `highlight` (índice global de triângulo) saem preenchidas. */
export function drawUv(canvas: HTMLCanvasElement, tris: Float32Array[], opts: { size?: number; color?: string; highlight?: ReadonlySet<number>; flipV?: boolean } = {}) {
  const size = opts.size ?? canvas.width
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, size, size)
  ctx.lineWidth = Math.max(1, size / 1024)
  ctx.strokeStyle = opts.color ?? '#FFFFFF'
  ctx.fillStyle = 'rgba(41, 41, 41, 0.55)'
  const flip = opts.flipV ?? false
  let tri = 0
  for (const t of tris) {
    for (let i = 0; i + 5 < t.length; i += 6, tri++) {
      const p = (k: number): [number, number] => [t[i + k * 2]! * size, (flip ? 1 - t[i + k * 2 + 1]! : t[i + k * 2 + 1]!) * size]
      const [a, b, c] = [p(0), p(1), p(2)]
      ctx.beginPath()
      ctx.moveTo(a[0], a[1])
      ctx.lineTo(b[0], b[1])
      ctx.lineTo(c[0], c[1])
      ctx.closePath()
      if (opts.highlight?.has(tri)) ctx.fill()
      ctx.stroke()
    }
  }
}

export async function uvPng(root: THREE.Object3D, size = 4096): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  drawUv(canvas, uvTriangles(root), { size })
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
  if (!blob) throw new Error('uv')
  return new Uint8Array(await blob.arrayBuffer())
}
