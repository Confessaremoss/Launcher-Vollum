// Miniaturas do catálogo: fila de 1 por vez num único WebGLRenderer pequeno, fora da tela.
// O PNG vai para o disco (cache do app); da segunda vez sai do disco sem tocar na GPU.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { api, type CatalogEntry } from '../../api'
import { diffusePng, modelGlb } from '../clothing/texture'

const SIZE = 192
const urls = new Map<string, string>()
const waiting = new Map<string, Array<(url: string | null) => void>>()
const queue: Array<{ key: string; item: CatalogEntry }> = []
let running = false
let renderer: THREE.WebGLRenderer | null = null

// v3: miniaturas refeitas com PNG opaco e BCnEncoder (as antigas podiam estar pretas).
export const thumbKey = (i: CatalogEntry) => `v3${i.gender}${i.pack}${i.slot}${String(i.drawable).padStart(3, '0')}`.replace(/[^a-z0-9]/gi, '').slice(0, 64)

function getRenderer() {
  if (renderer) return renderer
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(SIZE, SIZE, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.2
  renderer.setClearColor(0x000000, 0)
  return renderer
}

/** PNG (192px, fundo transparente) de um objeto 3D qualquer. Libera tudo da GPU depois. */
export async function renderObjectThumb(obj: THREE.Object3D, png?: Uint8Array | null): Promise<Uint8Array | null> {
  const scene = new THREE.Scene()
  scene.add(new THREE.AmbientLight(0xffffff, 0.7), new THREE.HemisphereLight(0xfff6ec, 0x2a2224, 0.9))
  const key = new THREE.DirectionalLight(0xffffff, 2)
  key.position.set(2, 3, 3)
  scene.add(key)
  let tex: THREE.Texture | null = null
  if (png) {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(png)], { type: 'image/png' }))
    tex = new THREE.Texture(bmp as unknown as HTMLImageElement)
    tex.flipY = false
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
  }
  obj.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    if (m.geometry.getAttribute('color')) m.geometry.deleteAttribute('color')
    if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals()
    if (tex || !m.material) m.material = new THREE.MeshStandardMaterial({ color: tex ? 0xffffff : 0xb8b8b8, vertexColors: false, metalness: 0, roughness: 0.85, side: THREE.DoubleSide, map: tex })
  })
  const box = new THREE.Box3().setFromObject(obj)
  const size = box.getSize(new THREE.Vector3())
  const centre = box.getCenter(new THREE.Vector3())
  const holder = new THREE.Group()
  obj.position.sub(centre)
  holder.add(obj)
  scene.add(holder)
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 1000)
  const r = Math.max(size.x, size.y, size.z) || 1
  cam.position.set(r * 0.5, r * 0.25, r * 2.1)
  cam.lookAt(0, 0, 0)
  const gl = getRenderer()
  gl.render(scene, cam)
  const blob = await new Promise<Blob | null>((ok) => gl.domElement.toBlob(ok, 'image/png'))
  obj.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.geometry.dispose()
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose()
  })
  tex?.dispose()
  THREE.Cache.clear()
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null
}

async function render(item: CatalogEntry): Promise<Uint8Array | null> {
  const ydd = await api.explorer.readFile(item.ydd.path)
  const ytd = item.ytds[0] ? await api.explorer.readFile(item.ytds[0].path).catch(() => undefined) : undefined
  const { glb } = await modelGlb(ydd, ytd)
  const png = await diffusePng(ytd ?? ydd).catch(() => null)
  const obj = (await new GLTFLoader().parseAsync(glb, '')).scene
  obj.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = undefined as unknown as THREE.Material })
  return renderObjectThumb(obj, png ?? null)
}

async function pump() {
  if (running) return
  running = true
  while (queue.length) {
    const job = queue.shift()!
    let url: string | null = null
    try {
      const png = await render(job.item)
      if (png) {
        await api.explorer.thumbPut(job.key, png).catch(() => {})
        url = URL.createObjectURL(new Blob([new Uint8Array(png)], { type: 'image/png' }))
      }
    } catch { url = null }
    if (url) urls.set(job.key, url)
    for (const cb of waiting.get(job.key) ?? []) cb(url)
    waiting.delete(job.key)
    // Respiro entre miniaturas: não prende CPU/GPU nem o leitor do GTA.
    await new Promise((r) => setTimeout(r, 60))
  }
  running = false
}

/** URL da miniatura (cache em memória → disco → fila de render). */
export function thumbnail(item: CatalogEntry, cb: (url: string | null) => void): () => void {
  const key = thumbKey(item)
  const hit = urls.get(key)
  if (hit) { cb(hit); return () => {} }
  let alive = true
  const done = (u: string | null) => { if (alive) cb(u) }
  const list = waiting.get(key)
  if (list) { list.push(done); return () => { alive = false } }
  waiting.set(key, [done])
  void api.explorer.thumbGet(key).then((png) => {
    const url = URL.createObjectURL(new Blob([new Uint8Array(png)], { type: 'image/png' }))
    urls.set(key, url)
    for (const c of waiting.get(key) ?? []) c(url)
    waiting.delete(key)
  }).catch(() => {
    queue.push({ key, item })
    void pump()
  })
  return () => { alive = false }
}

/** Esvazia a fila (troca de página): o que não apareceu na tela não é renderizado. */
export function clearThumbQueue() {
  for (const job of queue.splice(0)) waiting.delete(job.key)
}
