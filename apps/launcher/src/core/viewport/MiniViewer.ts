// Viewport compacto para prévia de roupas e peças (Explorer e Cloth Studio).
// Esquerdo gira, scroll zoom, meio pan; Shift+meio move na vertical; Espaço liga o giro automático.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export class MiniViewer {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100)
  private controls: OrbitControls
  private key = new THREE.DirectionalLight(0xffffff, 2.4)
  private fill = new THREE.HemisphereLight(0xecd3b5, 0x120406, 0.6)
  private model: THREE.Object3D | null = null
  private raf = 0
  private resize: ResizeObserver
  private verticalPan: { y: number; target: number } | null = null
  autoRotate = false
  /** Clique numa face: índice global do triângulo (mesma ordem de uvTriangles). */
  onFace: (tri: number | null) => void = () => {}
  private down: { x: number; y: number } | null = null

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.setClearColor(0x000000, 0)
    host.appendChild(this.renderer.domElement)
    this.renderer.domElement.className = 'block h-full w-full'
    this.key.position.set(2, 3, 2)
    this.scene.add(this.key, this.fill)
    this.camera.position.set(0, 0.2, 2.4)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }
    const el = this.renderer.domElement
    el.addEventListener('pointerdown', this.onDown, { capture: true })
    window.addEventListener('pointermove', this.onMove)
    window.addEventListener('pointerup', this.onUp)
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.fit()
    this.loop()
  }

  // Shift + botão do meio: só sobe/desce a câmera e o alvo.
  private onDown = (e: PointerEvent) => {
    if (e.button === 0) this.down = { x: e.clientX, y: e.clientY }
    if (e.button !== 1 || !e.shiftKey) return
    e.preventDefault()
    e.stopImmediatePropagation()
    this.verticalPan = { y: e.clientY, target: this.controls.target.y }
  }
  private onMove = (e: PointerEvent) => {
    if (!this.verticalPan) return
    const dy = ((e.clientY - this.verticalPan.y) / Math.max(1, this.host.clientHeight)) * this.camera.position.distanceTo(this.controls.target)
    const next = this.verticalPan.target + dy
    this.camera.position.y += next - this.controls.target.y
    this.controls.target.y = next
  }
  private onUp = (e: PointerEvent) => {
    this.verticalPan = null
    const d = this.down
    this.down = null
    if (!d || e.button !== 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || !this.model) return
    const r = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, this.camera)
    const hit = ray.intersectObject(this.model, true)[0]
    if (!hit || hit.faceIndex == null) return this.onFace(null)
    let offset = 0
    let found: number | null = null
    this.model.traverse((o) => {
      if (found !== null) return
      const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined
      if (!g?.getAttribute('uv')) return
      if (o === hit.object) { found = offset + (hit.faceIndex ?? 0); return }
      offset += Math.floor((g.getIndex()?.count ?? g.getAttribute('uv').count) / 3)
    })
    this.onFace(found)
  }

  private fit() {
    const w = Math.max(1, this.host.clientWidth)
    const h = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    if (this.autoRotate && this.model) this.model.rotation.y += 0.01
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  setLight(intensity: number, on = true) {
    this.key.intensity = on ? intensity : 0
    this.fill.intensity = on ? intensity * 0.25 : 0.15
  }

  clear() {
    if (this.model) this.scene.remove(this.model)
    this.model = null
  }

  async loadGlb(buffer: ArrayBuffer): Promise<THREE.Object3D> {
    this.clear()
    const gltf = await new GLTFLoader().parseAsync(buffer, '')
    const obj = gltf.scene
    const box = new THREE.Box3().setFromObject(obj)
    const size = box.getSize(new THREE.Vector3()).length() || 1
    const centre = box.getCenter(new THREE.Vector3())
    obj.position.sub(centre)
    const pivot = new THREE.Group()
    pivot.add(obj)
    this.scene.add(pivot)
    this.model = pivot
    this.controls.target.set(0, 0, 0)
    this.camera.position.set(0, size * 0.1, size * 1.4)
    this.camera.near = size / 200
    this.camera.far = size * 50
    this.camera.updateProjectionMatrix()
    return obj
  }

  /** Vista de frente (0) ou de costas (180) antes da captura. */
  setView(deg: 0 | 180) {
    if (!this.model) return
    this.model.rotation.y = 0
    const d = this.camera.position.distanceTo(this.controls.target)
    const a = THREE.MathUtils.degToRad(deg)
    this.camera.position.set(Math.sin(a) * d, this.controls.target.y, Math.cos(a) * d)
    this.controls.update()
  }

  /** PNG sem fundo do que está na tela. */
  async capture(): Promise<Uint8Array> {
    this.renderer.render(this.scene, this.camera)
    const blob = await new Promise<Blob | null>((ok) => this.renderer.domElement.toBlob(ok, 'image/png'))
    if (!blob) throw new Error('captura')
    return new Uint8Array(await blob.arrayBuffer())
  }

  /** Troca a textura de todas as malhas (live-sync do editor externo). */
  setTexture(png: Uint8Array) {
    if (!this.model) return
    const url = URL.createObjectURL(new Blob([new Uint8Array(png)], { type: "image/png" }))
    new THREE.TextureLoader().load(url, (tex) => {
      tex.flipY = false
      tex.colorSpace = THREE.SRGBColorSpace
      this.model?.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
        if (m && 'map' in m) { m.map = tex; m.needsUpdate = true }
      })
      URL.revokeObjectURL(url)
    })
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resize.disconnect()
    this.renderer.domElement.removeEventListener('pointerdown', this.onDown, { capture: true })
    window.removeEventListener('pointermove', this.onMove)
    window.removeEventListener('pointerup', this.onUp)
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
