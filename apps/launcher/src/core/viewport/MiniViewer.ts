// Viewport compacto para prévia de roupas e peças (Explorer e Cloth Studio).
// Esquerdo gira, scroll zoom, meio pan; Shift+meio move na vertical; Espaço liga o giro automático.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

/** O glb vindo do .ydd/.ydr não traz material: troca por um PBR claro (sem metal, sem cor de vértice escura). */
function studioMaterials(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
        // Opaco: muitas texturas do GTA guardam outra coisa no alfa e deixariam a peça invisível.
    mesh.material = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 0.75, side: THREE.DoubleSide })
  })
}

/** GTA é Z para cima; o three é Y. Se a malha está "deitada", põe de pé. */
export function isZUp(obj: THREE.Object3D): boolean {
  const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3())
  return size.z > size.y * 1.2
}

const zUpFix = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2)

/** Manequim simples (1,8 m, pés no chão) para quando o corpo do jogo não está no catálogo. */
function mannequin(): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: 0x8a7f74, roughness: 0.9, metalness: 0 })
  const add = (geo: THREE.BufferGeometry, x: number, y: number, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m) }
  add(new THREE.SphereGeometry(0.11, 24, 16), 0, 1.66)
  add(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 16), 0, 1.53)
  add(new THREE.CapsuleGeometry(0.17, 0.42, 6, 16), 0, 1.22)
  add(new THREE.CapsuleGeometry(0.045, 0.56, 4, 12), -0.25, 1.15)
  add(new THREE.CapsuleGeometry(0.045, 0.56, 4, 12), 0.25, 1.15)
  add(new THREE.CapsuleGeometry(0.07, 0.72, 4, 12), -0.1, 0.5)
  add(new THREE.CapsuleGeometry(0.07, 0.72, 4, 12), 0.1, 0.5)
  g.name = 'manequim'
  return g
}

export class MiniViewer {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100)
  private controls: OrbitControls
  // Luz de estúdio: ambiente + céu/chão + key, fill e rim. Padrão claro para ler a textura.
  private ambient = new THREE.AmbientLight(0xffffff, 0.55)
  private hemi = new THREE.HemisphereLight(0xfff6ec, 0x2a2224, 0.9)
  private key = new THREE.DirectionalLight(0xffffff, 2.2)
  private fill = new THREE.DirectionalLight(0xfff1e0, 1.1)
  private rim = new THREE.DirectionalLight(0xffffff, 1.4)
  private brightness = 1
  private model: THREE.Object3D | null = null
  private body: THREE.Object3D | null = null
  private raf = 0
  private resize: ResizeObserver
  private verticalPan: { y: number; target: number } | null = null
  autoRotate = false
  /** Precisa desenhar de novo (o loop só renderiza quando algo mudou). */
  private dirty = true
  /** Clique numa face: índice global do triângulo (mesma ordem de uvTriangles). */
  onFace: (tri: number | null) => void = () => {}
  private down: { x: number; y: number } | null = null

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.15
    host.appendChild(this.renderer.domElement)
    this.renderer.domElement.className = 'block h-full w-full'
    this.key.position.set(2.5, 3, 3)
    this.fill.position.set(-3, 1.5, 2)
    this.rim.position.set(0, 2.5, -3.5)
    this.scene.add(this.ambient, this.hemi, this.key, this.fill, this.rim)
    this.camera.position.set(0, 0.2, 2.4)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }
    this.controls.addEventListener('change', this.invalidate)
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
    this.dirty = true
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
    this.dirty = true
  }

  invalidate = () => {
    this.dirty = true
  }

  // Renderiza sob demanda: câmera parada e sem giro = GPU parada. Janela oculta = nada.
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    if (document.hidden) return
    if (this.autoRotate && this.model) { this.model.rotation.y += 0.01; this.dirty = true }
    if (this.breathing && this.body) { this.body.scale.y = 1 + Math.sin(performance.now() / 900) * 0.004; this.dirty = true }
    const moved = this.controls.update()
    if (!moved && !this.dirty) return
    this.dirty = false
    this.renderer.render(this.scene, this.camera)
  }

  /** Brilho geral do estúdio (1 = padrão). Mexe na exposição e nas luzes juntas. */
  setBrightness(value: number) {
    this.brightness = Math.max(0.1, value)
    this.renderer.toneMappingExposure = 1.15 * this.brightness
    this.dirty = true
  }

  /** Tira o modelo e libera geometria, material e textura da VRAM. */
  clear() {
    const old = this.model
    this.model = null
    this.body = null
    if (!old) return
    this.scene.remove(old)
    old.traverse((o) => {
      const mesh = o as THREE.Mesh
      mesh.geometry?.dispose()
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
      for (const m of mats) {
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose()
        m.dispose()
      }
    })
    THREE.Cache.clear()
    this.dirty = true
  }

  async loadGlb(buffer: ArrayBuffer, yUp = true): Promise<THREE.Object3D> {
    this.clear()
    const gltf = await new GLTFLoader().parseAsync(buffer, '')
    const obj = gltf.scene
    studioMaterials(obj)
    if (!yUp && isZUp(obj)) obj.quaternion.premultiply(zUpFix)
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
    this.dirty = true
    return obj
  }

  /**
   * Personagem + peças vestidas. `body` são as partes do corpo do jogo (mesmo espaço do ped: a peça cai
   * no lugar sozinha). Sem corpo, usa o manequim. Peça que cair fora do corpo encaixa pelo slot (`anchor`).
   * Devolve as raízes: corpo... e depois as peças, na ordem pedida.
   */
  async loadOnBody(body: ArrayBuffer[], pieces: Array<{ glb: ArrayBuffer; anchor: { y: number; h: number } }>, yUp = true): Promise<THREE.Object3D[]> {
    this.clear()
    const pivot = new THREE.Group()
    const roots: THREE.Object3D[] = []
    const parse = async (b: ArrayBuffer) => { const o = (await new GLTFLoader().parseAsync(b, '')).scene; studioMaterials(o); return o }
    const bodyGroup = new THREE.Group()
    bodyGroup.name = 'corpo'
    for (const b of body) { const o = await parse(b); bodyGroup.add(o); roots.push(o) }
    const usingMannequin = body.length === 0
    if (usingMannequin) bodyGroup.add(mannequin())
    pivot.add(bodyGroup)
    const objs: THREE.Object3D[] = []
    for (const p of pieces) { const o = await parse(p.glb); objs.push(o); pivot.add(o) }
    // O glb do sidecar já sai Y-up; o antigo podia vir Z-up. Decide pelo corpo do jogo quando existe.
    const ref = usingMannequin ? objs[0] : bodyGroup
    const zUp = !yUp && ref ? isZUp(ref) : false
    if (zUp) { if (!usingMannequin) bodyGroup.quaternion.premultiply(zUpFix); for (const o of objs) o.quaternion.premultiply(zUpFix) }
    pivot.updateMatrixWorld(true)
    const bodyBox = new THREE.Box3().setFromObject(bodyGroup)
    const bodyH = bodyBox.getSize(new THREE.Vector3()).y || 1.8
    objs.forEach((o, i) => {
      const anchor = pieces[i]!.anchor
      const box = new THREE.Box3().setFromObject(o)
      const fits = !usingMannequin && !box.isEmpty() && bodyBox.clone().expandByScalar(bodyH * 0.1).containsPoint(box.getCenter(new THREE.Vector3()))
      if (fits || box.isEmpty()) return
      // Segurança: sem osso/metadado que bata, centraliza e escala a peça na altura do slot.
      const size = box.getSize(new THREE.Vector3())
      o.scale.multiplyScalar(Math.min(Math.max((anchor.h * bodyH) / Math.max(size.y, 1e-4), 0.01), 100))
      pivot.updateMatrixWorld(true)
      const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())
      const bc = bodyBox.getCenter(new THREE.Vector3())
      o.position.add(new THREE.Vector3(bc.x - c.x, bodyBox.min.y + anchor.y * bodyH - c.y, bc.z - c.z))
    })
    roots.push(...objs)
    pivot.updateMatrixWorld(true)
    const all = new THREE.Box3().setFromObject(pivot)
    pivot.position.sub(all.getCenter(new THREE.Vector3()))
    this.scene.add(pivot)
    this.model = pivot
    this.body = bodyGroup
    const h = all.getSize(new THREE.Vector3()).y || 1.8
    pivot.updateMatrixWorld(true)
    const last = objs[objs.length - 1]
    const focus = last ? new THREE.Box3().setFromObject(last).getCenter(new THREE.Vector3()) : new THREE.Vector3()
    if (!Number.isFinite(focus.y)) focus.set(0, 0, 0)
    this.controls.target.copy(focus)
    this.camera.position.set(focus.x, focus.y + h * 0.05, focus.z + h * 1.1)
    this.camera.near = h / 500
    this.camera.far = h * 50
    this.camera.updateProjectionMatrix()
    this.dirty = true
    return roots
  }

  /** Cor do manequim (só o provisório) e do fundo; null = fundo transparente. */
  setColors(mannequinHex: number, background: number | null) {
    this.body?.traverse((o) => {
      if (o.parent?.name !== 'manequim') return
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      m?.color.setHex(mannequinHex)
    })
    this.scene.background = background === null ? null : new THREE.Color(background)
    this.dirty = true
  }

  /** Respiração sutil (escala do tronco). */
  breathing = false

  /** Vista lateral (90°). */
  setSide() {
    if (!this.model) return
    this.model.rotation.y = 0
    const d = this.camera.position.distanceTo(this.controls.target)
    this.camera.position.set(this.controls.target.x + d, this.controls.target.y, this.controls.target.z)
    this.controls.update()
    this.dirty = true
  }

  /** Vista de frente (0) ou de costas (180) antes da captura. */
  setView(deg: 0 | 180) {
    if (!this.model) return
    this.model.rotation.y = 0
    const d = this.camera.position.distanceTo(this.controls.target)
    const a = THREE.MathUtils.degToRad(deg)
    this.camera.position.set(Math.sin(a) * d, this.controls.target.y, Math.cos(a) * d)
    this.controls.update()
    this.dirty = true
  }

  /** PNG sem fundo do que está na tela. */
  async capture(): Promise<Uint8Array> {
    const bg = this.scene.background
    this.scene.background = null
    this.renderer.render(this.scene, this.camera)
    this.scene.background = bg
    const blob = await new Promise<Blob | null>((ok) => this.renderer.domElement.toBlob(ok, 'image/png'))
    if (!blob) throw new Error('captura')
    return new Uint8Array(await blob.arrayBuffer())
  }

  /** Troca a textura de todas as malhas (live-sync do editor externo). */
  setTexture(png: Uint8Array, target?: THREE.Object3D) {
    const root = target ?? this.model
    if (!root) return
    const url = URL.createObjectURL(new Blob([new Uint8Array(png)], { type: "image/png" }))
    new THREE.TextureLoader().load(url, (tex) => {
      tex.flipY = false
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 8
      root.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
        if (m && 'map' in m) { m.map?.dispose(); m.map = tex; m.needsUpdate = true }
      })
      URL.revokeObjectURL(url)
      this.dirty = true
    })
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.clear()
    this.resize.disconnect()
    this.renderer.domElement.removeEventListener('pointerdown', this.onDown, { capture: true })
    window.removeEventListener('pointermove', this.onMove)
    window.removeEventListener('pointerup', this.onUp)
    this.controls.removeEventListener('change', this.invalidate)
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
