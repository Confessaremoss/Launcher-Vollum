// Viewport do módulo Carros: glb do .yft (uma malha por geometria, nomeada pelo osso), modos de
// visualização, câmeras, grid/bounds/pivôs, seleção por clique e texturas do .ytd por slot.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { diffuseOf, wrapUvTriangles } from './textureSources'

export type ViewMode = 'solid' | 'texture' | 'wire' | 'xray'
/** Slot especial do Texture Studio: todas as malhas. */
export const ALL = '*'
export type CamView = 'front' | 'back' | 'left' | 'right' | 'top' | 'reset'

/** Textura difusa de uma malha: a primeira que não é normal/specular. */

export function diffuseSlot(textures: string[]): string | null {
  return textures.find((t) => !/(_n|_s|_nrm|_spec|normal|spec)(\b|$)/i.test(t)) ?? textures[0] ?? null
}

export class VehicleViewer {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(40, 1, 0.01, 500)
  private controls: OrbitControls
  private root: THREE.Group | null = null
  private meshes = new Map<string, THREE.Mesh>()
  private maps = new Map<string, THREE.Texture>()
  /** Mesma textura com o alfa original (vidro, decal, recorte). */
  private alphaMaps = new Map<string, THREE.Texture>()
  private grid = new THREE.GridHelper(20, 40, 0x3a3a3a, 0x242424)
  private helpers = new THREE.Group()
  private mode: ViewMode = 'texture'
  private selected: string | null = null
  private hidden = new Set<string>()
  private marked = new Set<string>()
  private size = 5
  private raf = 0
  private dirty = true
  private resize: ResizeObserver
  private down: { x: number; y: number } | null = null
  spin = false
  onPick: ((name: string | null) => void) | null = null

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    host.appendChild(this.renderer.domElement)
    this.renderer.domElement.className = 'block h-full w-full'
    this.scene.background = new THREE.Color(0x171717)
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2a2a, 1.6))
    const key = new THREE.DirectionalLight(0xffffff, 1.8)
    key.position.set(4, 6, 5)
    this.scene.add(key)
    const fill = new THREE.DirectionalLight(0xffffff, 0.7)
    fill.position.set(-5, 3, -4)
    this.scene.add(fill)
    this.scene.add(this.grid, this.helpers)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = false
    this.controls.addEventListener('change', () => { this.dirty = true })
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.renderer.domElement.addEventListener('pointerdown', this.onDown)
    this.renderer.domElement.addEventListener('pointerup', this.onUp)
    this.fit()
    const loop = () => {
      this.raf = requestAnimationFrame(loop)
      if (this.spin && this.root) { this.root.rotation.y += 0.006; this.dirty = true }
      if (!this.dirty) return
      this.dirty = false
      this.renderer.render(this.scene, this.camera)
    }
    loop()
  }

  private fit() {
    const w = Math.max(1, this.host.clientWidth)
    const h = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.dirty = true
  }

  private onDown = (e: PointerEvent) => { this.down = { x: e.clientX, y: e.clientY } }
  private onUp = (e: PointerEvent) => {
    if (!this.down || Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 4 || e.button !== 0) return
    const r = this.renderer.domElement.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera)
    const hit = ray.intersectObjects([...this.meshes.values()].filter((m) => m.visible), false)[0]
    this.onPick?.(hit ? hit.object.name : null)
  }

  async load(glb: ArrayBuffer) {
    this.clear()
    const scene = (await new GLTFLoader().parseAsync(glb, '')).scene
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const node = mesh.name ? mesh : mesh.parent
      const name = node?.name || `malha ${this.meshes.size}`
      mesh.name = name
      const extras = (node?.userData ?? {}) as { textures?: string[]; samplers?: Record<string, string>; bucket?: string }
      // Difusa pelo parâmetro real do shader (DiffuseSampler); livery = DiffuseSampler2, no UV1.
      mesh.userData.slot = diffuseOf({ samplers: extras.samplers, textures: extras.textures ?? [] })
      mesh.userData.livery = extras.samplers?.DiffuseSampler2?.toLowerCase() ?? null
      mesh.userData.bucket = extras.bucket ?? 'opaque'
      mesh.userData.textures = (extras.textures ?? []).map((t) => t.toLowerCase())
      if (!mesh.geometry.getAttribute('normal')) mesh.geometry.computeVertexNormals()
      mesh.material = new THREE.MeshStandardMaterial({ color: 0xb8b8b8, metalness: 0, roughness: 0.85, side: THREE.DoubleSide })
      this.meshes.set(name, mesh)
    })
    this.root = new THREE.Group()
    this.root.position.y = this.raise
    this.root.add(scene)
    this.scene.add(this.root)
    const box = new THREE.Box3().setFromObject(scene)
    this.size = box.getSize(new THREE.Vector3()).length() || 5
    this.grid.position.y = box.min.y
    this.grid.scale.setScalar(this.size / 10)
    this.applyMode()
    this.view('reset')
  }

  clear() {
    if (this.root) {
      this.root.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        m.geometry.dispose()
        ;(m.material as THREE.Material).dispose()
      })
      this.scene.remove(this.root)
    }
    for (const t of this.maps.values()) t.dispose()
    for (const t of this.alphaMaps.values()) t.dispose()
    this.maps.clear()
    this.alphaMaps.clear()
    this.meshes.clear()
    this.helpers.clear()
    this.root = null
    this.dirty = true
  }

  /** Textura PNG de um slot (aplica nas malhas que usam esse slot como difusa). alpha = cópia com o alfa original. */
  async setSlotTexture(slot: string, png: Uint8Array, alpha?: Uint8Array | null) {
    const key = slot.toLowerCase()
    const tex = await loadTexture(png)
    this.maps.get(key)?.dispose()
    this.maps.set(key, tex)
    if (alpha) {
      const a = await loadTexture(alpha)
      this.alphaMaps.get(key)?.dispose()
      this.alphaMaps.set(key, a)
    }
    this.applyMode()
  }

  /** Malhas com shader de alfa/decal/recorte que usam o slot: só elas precisam da cópia com alfa. */
  needsAlpha(slot: string): boolean {
    const s = slot.toLowerCase()
    return [...this.meshes.values()].some((m) => m.userData.slot === s && m.userData.bucket !== 'opaque')
  }

  /** Malhas que têm textura no 3D agora (diagnóstico). */
  texturedCount(): { meshes: number; textured: number } {
    let textured = 0
    for (const m of this.meshes.values()) if (this.maps.has(String(m.userData.slot ?? ''))) textured++
    return { meshes: this.meshes.size, textured }
  }

  setMode(mode: ViewMode) { this.mode = mode; this.applyMode() }

  private applyMode() {
    for (const [name, mesh] of this.meshes) {
      const m = mesh.material as THREE.MeshStandardMaterial
      const slot = String(mesh.userData.slot ?? '')
      const bucket = String(mesh.userData.bucket ?? 'opaque')
      const alphaMap = bucket !== 'opaque' ? this.alphaMaps.get(slot) ?? null : null
      const map = this.mode === 'texture' ? alphaMap ?? this.maps.get(slot) ?? null : null
      const blend = this.mode === 'texture' && !!alphaMap && (bucket === 'alpha' || bucket === 'decal')
      m.map = map
      m.color.set(map ? 0xffffff : 0xb8b8b8)
      m.wireframe = this.mode === 'wire'
      m.transparent = this.mode === 'xray' || blend
      m.opacity = this.mode === 'xray' ? 0.28 : 1
      m.alphaTest = this.mode === 'texture' && alphaMap && bucket === 'cutout' ? 0.5 : 0
      m.depthWrite = this.mode !== 'xray' && !blend
      // Decal fica colado na carroceria: empurra na profundidade para não piscar.
      m.polygonOffset = bucket === 'decal'
      m.polygonOffsetFactor = bucket === 'decal' ? -1 : 0
      m.emissive.set(name === this.selected || this.marked.has(name) ? 0xffffff : 0x000000)
      m.emissiveIntensity = this.marked.has(name) && name !== this.selected ? 0.5 : 1
      m.needsUpdate = true
      mesh.visible = !this.hidden.has(name)
    }
    this.dirty = true
  }

  select(name: string | null) { this.selected = name; this.applyMode() }
  setHidden(names: Set<string>) { this.hidden = new Set(names); this.applyMode() }
  /** Marcadas para remoção (realce bordô). */
  setMarked(names: Set<string>) { this.marked = new Set(names); this.applyMode() }

  setHelpers(opts: { grid: boolean; bounds: boolean; pivots: boolean }) {
    this.grid.visible = opts.grid
    this.helpers.clear()
    if (this.root && opts.bounds) this.helpers.add(new THREE.Box3Helper(new THREE.Box3().setFromObject(this.root), 0xffffff))
    if (opts.pivots) {
      for (const mesh of this.meshes.values()) {
        if (!mesh.visible) continue
        const c = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3())
        const a = new THREE.AxesHelper(this.size * 0.02)
        a.position.copy(c)
        this.helpers.add(a)
      }
    }
    this.dirty = true
  }

  /** Tem UV1 (canal de livery) em alguma malha do slot? */
  hasUv1(slot: string): boolean {
    return [...this.meshes.values()].some((m) => this.usesSlot(m, slot) && !!m.geometry.getAttribute('uv1'))
  }

  private raise = 0
  private marker: THREE.Mesh | null = null

  /** fSuspensionRaise: sobe/desce a carroceria (metros). */
  setRaise(m: number) {
    this.raise = m
    if (this.root) this.root.position.y = m
    this.dirty = true
  }

  /** Marcador do vecCentreOfMassOffset (eixos do GTA: X lado, Y frente, Z cima). */
  setMarker(v: [number, number, number] | null) {
    if (!v) { this.marker?.removeFromParent(); this.marker = null; this.dirty = true; return }
    if (!this.marker) {
      this.marker = new THREE.Mesh(new THREE.SphereGeometry(this.size * 0.012, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }))
      this.marker.renderOrder = 10
      this.scene.add(this.marker)
    }
    this.marker.position.set(v[0], v[2] + this.raise, -v[1])
    this.dirty = true
  }

  /** Foca a câmera na peça (tecla F). */
  focus(name: string) {
    this.focusMany([name])
  }

  /** Enquadra várias malhas juntas (peça inteira = todas as malhas do mesmo osso). */
  focusMany(names: string[]) {
    const box = new THREE.Box3()
    for (const n of names) {
      const mesh = this.meshes.get(n)
      if (mesh) box.expandByObject(mesh)
    }
    if (box.isEmpty()) return
    const c = box.getCenter(new THREE.Vector3())
    const r = Math.max(box.getSize(new THREE.Vector3()).length(), this.size * 0.05)
    const dir = this.camera.position.clone().sub(this.controls.target).normalize()
    this.controls.target.copy(c)
    this.camera.position.copy(c).addScaledVector(dir, r * 1.8)
    this.controls.update()
    this.dirty = true
  }

  /** Câmeras fixas. O carro do GTA aponta para -Z depois da conversão para Y-up. */
  view(v: CamView) {
    const d = this.size * 0.9
    const pos: Record<CamView, [number, number, number]> = {
      front: [0, d * 0.15, -d], back: [0, d * 0.15, d], left: [-d, d * 0.15, 0], right: [d, d * 0.15, 0], top: [0, d, 0.001], reset: [d * 0.7, d * 0.4, -d * 0.7],
    }
    if (this.root) this.root.rotation.y = 0
    this.camera.position.set(...pos[v])
    this.camera.near = this.size / 500
    this.camera.far = this.size * 50
    this.camera.updateProjectionMatrix()
    this.controls.target.set(0, 0, 0)
    this.controls.update()
    this.dirty = true
  }

  /** Malhas que usam o slot (como difusa ou em qualquer parâmetro do shader). */
  private usesSlot(mesh: THREE.Mesh, slot: string): boolean {
    // '*' = todas as malhas (UV do carro inteiro, mesmo sem textura no shader).
    if (slot === ALL) return true
    const s = slot.toLowerCase()
    return String(mesh.userData.slot ?? '') === s || mesh.userData.livery === s || ((mesh.userData.textures as string[] | undefined) ?? []).includes(s)
  }

  /** Canais UV que as malhas do slot têm (UV0 = base, UV1 = livery). */
  uvChannels(slot: string): { uv0: boolean; uv1: boolean; meshes: number } {
    let uv0 = false
    let uv1 = false
    let meshes = 0
    for (const m of this.meshes.values()) {
      if (!this.usesSlot(m, slot)) continue
      meshes++
      uv0 ||= !!m.geometry.getAttribute('uv')
      uv1 ||= !!m.geometry.getAttribute('uv1')
    }
    return { uv0, uv1, meshes }
  }

  /** Triângulos UV (u0,v0,u1,v1,u2,v2...) das malhas que usam o slot; canal 1 = UV de livery. */
  /**
   * channel 'auto': cada malha no canal que o shader usa para o slot (livery/DiffuseSampler2 = UV1,
   * o resto = UV0). Saída já trazida para 0–1 por triângulo (UV repetido do GTA).
   */
  uvTriangles(slot: string, channel: 0 | 1 | 'auto' = 'auto'): Float32Array {
    const out: number[] = []
    const s = slot.toLowerCase()
    for (const mesh of this.meshes.values()) {
      if (!this.usesSlot(mesh, slot)) continue
      const ch = channel === 'auto' ? (mesh.userData.livery === s && mesh.userData.slot !== s ? 1 : 0) : channel
      const uv = mesh.geometry.getAttribute(ch === 1 ? 'uv1' : 'uv')
      if (!uv) continue
      const idx = mesh.geometry.getIndex()
      const n = idx ? idx.count : uv.count
      for (let i = 0; i < n; i++) {
        const k = idx ? idx.getX(i) : i
        out.push(uv.getX(k), uv.getY(k))
      }
    }
    return wrapUvTriangles(out)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.clear()
    this.resize.disconnect()
    this.renderer.domElement.removeEventListener('pointerdown', this.onDown)
    this.renderer.domElement.removeEventListener('pointerup', this.onUp)
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}

async function loadTexture(png: Uint8Array): Promise<THREE.Texture> {
  const url = URL.createObjectURL(new Blob([new Uint8Array(png)], { type: 'image/png' }))
  try {
    const tex = await new THREE.TextureLoader().loadAsync(url)
    // glTF e GTA: UV com origem no canto de cima; não inverter.
    tex.flipY = false
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.anisotropy = 8
    return tex
  } finally {
    URL.revokeObjectURL(url)
  }
}
