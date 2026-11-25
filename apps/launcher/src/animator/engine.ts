// Viewport 3D do Gun Animator: carrega a arma, anima peças, desenha efeitos e simula estados (andar, atirar...).
// Tudo roda localmente no WebView; nada sai do PC.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { pictureCanvas } from './pictures'
import type { Anchor, Attachment, Axis, Effect, MaterialOverride, Motion, PartConfig, PicturesEffect, Project, TracersEffect, TrailEffect, Vec3 } from './types'

export type ModelInfo = { name: string; triangles: number; materials: number; parts: string[]; materialNames: string[] }
export type PreviewState = 'idle' | 'walk' | 'sprint' | 'turn' | 'aim' | 'fire' | 'reload' | 'jolt'
export type ViewOptions = { partColours: boolean; grid: boolean; partsOnly: boolean }
export type PickHandler = (hit: { mesh: string; point: Vec3 } | null) => void

const AXIS: Record<Axis, THREE.Vector3> = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }
const deg = THREE.MathUtils.degToRad
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3))
const tri = (x: number) => 1 - 4 * Math.abs(Math.round(x - 0.25) - (x - 0.25))

type Pivot = { group: THREE.Group; basePos: THREE.Vector3; baseQuat: THREE.Quaternion; key: string }
type Particle = { sprite: THREE.Sprite; vel: THREE.Vector3; age: number; life: number }
type Tracer = { mesh: THREE.Mesh; dir: THREE.Vector3; travelled: number; range: number; speed: number }
type FxState = {
  key: string
  sprites: THREE.Sprite[]
  particles: Particle[]
  trail?: { mesh: THREE.Mesh; points: Array<{ p: THREE.Vector3; t: number }> }
  tracers: Tracer[]
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(40, 1, 0.01, 200)
  private controls: OrbitControls
  private grid = new THREE.GridHelper(4, 40, 0x800020, 0x2a1418)
  private root = new THREE.Group()
  private model: THREE.Object3D | null = null
  private meshes = new Map<string, THREE.Mesh>()
  private originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
  private pivots = new Map<string, Pivot>()
  private selection: THREE.BoxHelper | null = null
  private selected: string | null = null
  private project: Project | null = null
  private view: ViewOptions = { partColours: false, grid: true, partsOnly: false }
  private preview: PreviewState = 'idle'
  private clock = new THREE.Clock()
  private time = 0
  private motionTime = new Map<string, number>()
  private lastShot = -10
  private fireEnv = 0
  private recoil = 0
  private fx = new Map<string, FxState>()
  private customImages = new Map<string, HTMLImageElement>()
  private resize: ResizeObserver
  private raf = 0
  private size = 1
  private active = true
  private attachObjs = new Map<string, { obj: THREE.Object3D; key: string }>()
  private attachPreviews = new Map<string, THREE.Object3D>()
  private texCache = new Map<string, THREE.Texture>()
  private scrolling: Array<{ tex: THREE.Texture; u: number; v: number }> = []
  placing = false
  onPick: PickHandler = () => {}

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.setClearColor(0x050203)
    host.appendChild(this.renderer.domElement)
    this.renderer.domElement.className = 'block h-full w-full'

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.fog = new THREE.Fog(0x050203, 6, 14)
    const key = new THREE.DirectionalLight(0xfff1e0, 1.6)
    key.position.set(3, 4, 2)
    const rim = new THREE.DirectionalLight(0x800020, 2.2)
    rim.position.set(-3, 1.5, -2.5)
    this.scene.add(new THREE.HemisphereLight(0xecd3b5, 0x120406, 0.35), key, rim, this.grid, this.root)
    ;(this.grid.material as THREE.Material).transparent = true
    ;(this.grid.material as THREE.Material).opacity = 0.5

    this.camera.position.set(1.4, 0.6, 1.6)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08

    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.fit()
    this.bindPicking()
    this.raf = requestAnimationFrame(this.loop)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resize.disconnect()
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private fit() {
    const w = Math.max(1, this.host.clientWidth)
    const h = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  // ------------------------------------------------------------------ modelo
  async load(buffer: ArrayBuffer, name: string): Promise<ModelInfo> {
    const ext = name.toLowerCase().split('.').pop() ?? ''
    let model: THREE.Object3D
    if (ext === 'fbx') model = new FBXLoader().parse(buffer, '')
    else if (ext === 'obj') model = new OBJLoader().parse(new TextDecoder().decode(buffer))
    else model = (await new GLTFLoader().parseAsync(buffer, '')).scene
    this.clearModel()
    const seen = new Set<string>()
    let triangles = 0
    const materials = new Set<string>()
    let i = 0
    const matNames = new Set<string>()
    model.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return
      const mesh = o as THREE.Mesh
      i++
      let n = (mesh.name || 'peca').replace(/\s+/g, '_')
      if (seen.has(n)) n = `${n}_${i}`
      seen.add(n)
      mesh.name = n
      this.meshes.set(n, mesh)
      this.originals.set(mesh, mesh.material)
      const g = mesh.geometry
      triangles += (g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        materials.add(m.uuid)
        if (!m.name) m.name = `material_${materials.size}`
        matNames.add(m.name)
      }
    })
    // Centraliza a arma na origem, apoiada no grid.
    const box = new THREE.Box3().setFromObject(model)
    const c = box.getCenter(new THREE.Vector3())
    model.position.sub(c)
    const sz = box.getSize(new THREE.Vector3())
    this.size = Math.max(sz.x, sz.y, sz.z) || 1
    this.grid.position.y = -sz.y / 2 - this.size * 0.15
    this.root.add(model)
    this.model = model
    this.root.updateMatrixWorld(true)
    this.camera.position.set(this.size * 1.1, this.size * 0.45, this.size * 1.3)
    this.controls.target.set(0, 0, 0)
    this.camera.near = this.size / 200
    this.camera.far = this.size * 60
    this.camera.updateProjectionMatrix()
    if (this.project) this.applyProject(this.project)
    return { name, triangles: Math.round(triangles), materials: materials.size, parts: [...this.meshes.keys()], materialNames: [...matNames] }
  }

  private clearModel() {
    for (const s of this.fx.values()) this.disposeFx(s)
    this.fx.clear()
    this.pivots.clear()
    this.attachObjs.clear()
    this.meshes.clear()
    this.originals.clear()
    this.setSelected(null)
    if (this.model) this.root.remove(this.model)
    this.model = null
  }

  // ------------------------------------------------------------------ projeto
  applyProject(p: Project) {
    this.project = p
    if (!this.model) return
    for (const part of p.parts) this.ensurePivot(part)
    for (const [name, pv] of this.pivots) {
      if (!p.parts.some((x) => x.mesh === name)) this.removePivot(name, pv)
    }
    this.applyMaterials()
    this.syncAttachments(p.attachments ?? [])
    const ids = new Set(p.effects.map((e) => e.id))
    for (const [id, s] of this.fx) if (!ids.has(id)) { this.disposeFx(s); this.fx.delete(id) }
  }

  setView(v: ViewOptions) {
    this.view = v
    this.grid.visible = v.grid
    this.applyMaterials()
  }

  setPreview(s: PreviewState) {
    this.preview = s
  }

  setSelected(name: string | null) {
    this.selected = name
    if (this.selection) {
      this.scene.remove(this.selection)
      this.selection.dispose()
      this.selection = null
    }
    const mesh = name ? this.meshes.get(name) : undefined
    if (mesh) {
      this.selection = new THREE.BoxHelper(mesh, 0xecd3b5)
      this.scene.add(this.selection)
    }
  }

  setCustomImage(effectId: string, img: HTMLImageElement | null) {
    if (img) this.customImages.set(effectId, img)
    else this.customImages.delete(effectId)
    const s = this.fx.get(effectId)
    if (s) s.key = ''
  }

  fire() {
    this.lastShot = this.time
    this.recoil = 1
    for (const e of this.project?.effects ?? []) {
      if (e.kind === 'pictures' && e.movement === 'burst') this.burst(e)
      if (e.kind === 'tracers') this.shootTracer(e)
    }
  }

  /** Caixa da peça em coordenadas do modelo. */
  partBox(name: string): THREE.Box3 | null {
    const mesh = this.meshes.get(name)
    if (!mesh || !this.model) return null
    mesh.geometry.computeBoundingBox()
    const bb = mesh.geometry.boundingBox?.clone()
    if (!bb) return null
    this.model.updateMatrixWorld(true)
    const toModel = new THREE.Matrix4().copy(this.model.matrixWorld).invert().multiply(mesh.matrixWorld)
    return bb.applyMatrix4(toModel)
  }

  private pivotPoint(part: PartConfig): THREE.Vector3 {
    if (part.pivotPreset === 'custom') return new THREE.Vector3(...part.pivot)
    const box = this.partBox(part.mesh)
    if (!box) return new THREE.Vector3()
    const c = box.getCenter(new THREE.Vector3())
    const b = this.barrelLocal()
    if (part.pivotPreset === 'top') c.y = box.max.y
    if (part.pivotPreset === 'bottom') c.y = box.min.y
    if (part.pivotPreset === 'front' || part.pivotPreset === 'back') {
      const k = (['x', 'y', 'z'] as const).find((a) => Math.abs(b[a]) > 0.5) ?? 'x'
      const front = b[k] > 0 ? box.max[k] : box.min[k]
      const back = b[k] > 0 ? box.min[k] : box.max[k]
      c[k] = part.pivotPreset === 'front' ? front : back
    }
    return c
  }

  private ensurePivot(part: PartConfig) {
    const mesh = this.meshes.get(part.mesh)
    if (!mesh || !this.model) return
    const p = this.pivotPoint(part)
    const key = p.toArray().map((v) => v.toFixed(5)).join(',')
    const existing = this.pivots.get(part.mesh)
    if (existing && existing.key === key) return
    if (existing) this.removePivot(part.mesh, existing)
    const group = new THREE.Group()
    group.name = `pivot:${part.mesh}`
    group.position.copy(p)
    this.model.add(group)
    this.model.updateMatrixWorld(true)
    group.attach(mesh)
    this.pivots.set(part.mesh, { group, basePos: group.position.clone(), baseQuat: group.quaternion.clone(), key })
  }

  private removePivot(name: string, pv: Pivot) {
    const mesh = this.meshes.get(name)
    pv.group.position.copy(pv.basePos)
    pv.group.quaternion.copy(pv.baseQuat)
    pv.group.updateMatrixWorld(true)
    if (mesh && this.model) this.model.attach(mesh)
    pv.group.removeFromParent()
    this.pivots.delete(name)
  }

  private applyMaterials() {
    this.scrolling = []
    let i = 0
    const configured = new Set(this.project?.parts.map((p) => p.mesh) ?? [])
    for (const [name, mesh] of this.meshes) {
      i++
      const original = this.originals.get(mesh)!
      mesh.visible = !this.view.partsOnly || configured.has(name)
      if (this.view.partColours) {
        const hue = (i * 0.137) % 1
        mesh.material = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue, 0.55, 0.5), roughness: 0.6 })
        continue
      }
      const glow = this.project?.parts.find((p) => p.mesh === name)?.glow
      const overrides = this.project?.materials ?? []
      const touched = (Array.isArray(original) ? original : [original]).some((m) => overrides.some((o) => o.material === m.name))
      if ((!glow || glow.intensity <= 0) && !touched) {
        mesh.material = original
        continue
      }
      const list = (Array.isArray(original) ? original : [original]).map((m) => {
        const c = m.clone() as THREE.MeshStandardMaterial
        const o = overrides.find((x) => x.material === m.name)
        if (o && 'roughness' in c) {
          const map = this.textureFor(o, (m as THREE.MeshStandardMaterial).map ?? null)
          c.map = map
          c.color = new THREE.Color(o.tint)
          c.roughness = o.roughness
          c.metalness = o.metalness
          c.emissive = new THREE.Color(o.emissive)
          c.emissiveIntensity = o.emissiveIntensity
          if (o.emissiveIntensity > 0 && map) c.emissiveMap = map
          if (map && (o.scrollU || o.scrollV)) this.scrolling.push({ tex: map, u: o.scrollU, v: o.scrollV })
          c.needsUpdate = true
        }
        if (glow && glow.intensity > 0 && 'emissive' in c) {
          c.emissive = new THREE.Color(glow.color)
          c.emissiveIntensity = glow.intensity
        }
        return c
      })
      mesh.material = Array.isArray(original) ? list : list[0]!
    }
  }

  /** Pausa a renderização quando a aba não está visível. */
  setActive(on: boolean) {
    this.active = on
  }

  /** Modelo de prévia de um anexo (glb/fbx/obj) ou null para voltar ao marcador. */
  async setAttachmentPreview(id: string, file: { name: string; buffer: ArrayBuffer } | null) {
    const old = this.attachPreviews.get(id)
    old?.removeFromParent()
    this.attachPreviews.delete(id)
    if (file) {
      const ext = file.name.toLowerCase().split('.').pop() ?? ''
      const obj = ext === 'fbx' ? new FBXLoader().parse(file.buffer, '') : ext === 'obj' ? new OBJLoader().parse(new TextDecoder().decode(file.buffer)) : (await new GLTFLoader().parseAsync(file.buffer, '')).scene
      this.attachPreviews.set(id, obj)
    }
    const cur = this.attachObjs.get(id)
    if (cur) cur.key = ''
    if (this.project) this.syncAttachments(this.project.attachments ?? [])
  }

  private syncAttachments(list: Attachment[]) {
    if (!this.model) return
    const ids = new Set(list.map((a) => a.id))
    for (const [id, a] of this.attachObjs) if (!ids.has(id)) { a.obj.removeFromParent(); this.attachObjs.delete(id) }
    for (const a of list) {
      const preview = this.attachPreviews.get(a.id)
      const key = `${preview ? preview.uuid : 'marker'}|${a.at.join(',')}`
      const cur = this.attachObjs.get(a.id)
      if (cur && cur.key === key) continue
      cur?.obj.removeFromParent()
      const obj = preview ?? new THREE.Mesh(new THREE.OctahedronGeometry(this.size * 0.025), new THREE.MeshBasicMaterial({ color: 0xecd3b5, wireframe: true }))
      obj.position.set(...a.at)
      obj.name = `attach:${a.id}`
      this.model.add(obj)
      this.attachObjs.set(a.id, { obj, key })
    }
  }

  materialNames(): string[] {
    const names = new Set<string>()
    for (const m of this.originals.values()) for (const x of Array.isArray(m) ? m : [m]) names.add(x.name)
    return [...names]
  }

  /** Aplica filtros (brilho, contraste, saturação, matiz) numa imagem e devolve um canvas. */
  static processImage(img: CanvasImageSource & { width: number; height: number }, o: MaterialOverride): HTMLCanvasElement {
    const c = document.createElement('canvas')
    const max = 2048
    const k = Math.min(1, max / Math.max(img.width, img.height))
    c.width = Math.max(1, Math.round(img.width * k))
    c.height = Math.max(1, Math.round(img.height * k))
    const g = c.getContext('2d')!
    g.filter = `brightness(${o.brightness}) contrast(${o.contrast}) saturate(${o.saturation}) hue-rotate(${o.hue}deg)`
    g.drawImage(img, 0, 0, c.width, c.height)
    return c
  }

  private textureFor(o: MaterialOverride, original: THREE.Texture | null): THREE.Texture | null {
    const filtersOff = o.brightness === 1 && o.contrast === 1 && o.saturation === 1 && o.hue === 0
    const key = `${o.map ? o.map.length + ':' + o.map.slice(-40) : original?.uuid ?? 'none'}|${o.brightness}|${o.contrast}|${o.saturation}|${o.hue}`
    const hit = this.texCache.get(key)
    if (hit) return hit
    let source: (CanvasImageSource & { width: number; height: number }) | null = null
    if (o.map) {
      const img = new Image()
      img.src = o.map
      if (!img.complete) {
        img.onload = () => { this.texCache.delete(key); this.applyMaterials() }
        return original
      }
      source = img
    } else if (original && !filtersOff) {
      const im = original.image as (CanvasImageSource & { width: number; height: number }) | undefined
      if (im && im.width) source = im
    }
    if (!source) return original
    const tex = new THREE.CanvasTexture(Stage.processImage(source, o))
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    if (original) {
      tex.flipY = original.flipY
      tex.repeat.copy(original.repeat)
    } else tex.flipY = false
    this.texCache.set(key, tex)
    return tex
  }

  // ------------------------------------------------------------------ seleção
  private bindPicking() {
    const el = this.renderer.domElement
    let down: { x: number; y: number } | null = null
    el.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }))
    el.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return
      down = null
      const r = el.getBoundingClientRect()
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      const ray = new THREE.Raycaster()
      ray.setFromCamera(ndc, this.camera)
      const hits = ray.intersectObjects([...this.meshes.values()].filter((m) => m.visible), false)
      const h = hits[0]
      if (!h || !this.model) return this.onPick(null)
      const local = this.model.worldToLocal(h.point.clone())
      this.onPick({ mesh: h.object.name, point: [local.x, local.y, local.z] })
    })
  }

  // ------------------------------------------------------------------ loop
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(this.clock.getDelta(), 0.05)
    if (!this.active) return
    for (const s of this.scrolling) {
      s.tex.offset.x = (s.tex.offset.x + s.u * dt) % 1
      s.tex.offset.y = (s.tex.offset.y + s.v * dt) % 1
    }
    this.time += dt
    const t = this.time
    const w = this.project?.weapon
    if (this.preview === 'fire' && w) {
      const interval = w.fullAuto ? 1 / Math.max(1, w.fireRate) : 0.45
      if (t - this.lastShot >= interval) this.fire()
    }
    this.fireEnv = t - this.lastShot < 0.6 ? 1 : Math.max(0, this.fireEnv - dt * 2)
    this.recoil = Math.max(0, this.recoil - dt * 9)
    this.applySway(t)
    this.animateParts(dt)
    this.root.updateMatrixWorld(true)
    this.updateEffects(dt, t)
    this.selection?.update()
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  private applySway(t: number) {
    const r = this.root
    r.position.set(0, 0, 0)
    r.rotation.set(0, 0, 0)
    const s = this.size
    const kick = this.recoil * (this.project?.weapon.recoil ?? 0.3)
    const b = this.barrelLocal()
    r.position.addScaledVector(b, -kick * s * 0.06)
    r.rotation.z += kick * deg(6) * (b.x >= 0 ? 1 : -1)
    switch (this.preview) {
      case 'walk':
        r.position.y += Math.sin(t * Math.PI * 3.6) * s * 0.012
        r.rotation.x += Math.sin(t * Math.PI * 1.8) * deg(1.5)
        break
      case 'sprint':
        r.position.y += Math.sin(t * Math.PI * 5.2) * s * 0.025
        r.rotation.y += deg(22)
        r.rotation.x += Math.sin(t * Math.PI * 2.6) * deg(4)
        break
      case 'turn':
        r.rotation.y += Math.sin(t * 1.4) * deg(18)
        break
      case 'reload': {
        const ph = (t % 2.2) / 2.2
        const dip = ph < 0.25 ? ease(ph / 0.25) : ph > 0.75 ? 1 - ease((ph - 0.75) / 0.25) : 1
        r.rotation.x += dip * deg(28)
        r.position.y -= dip * s * 0.08
        break
      }
      case 'jolt': {
        const ph = t % 1.3
        const k = Math.exp(-ph * 9)
        r.position.x += Math.sin(ph * 60) * k * s * 0.03
        r.rotation.z += Math.sin(ph * 45) * k * deg(5)
        break
      }
      default:
        break
    }
  }

  private envFor(m: Motion): number {
    if (m.plays === 'fire') return this.fireEnv
    if (m.plays === 'reload') return this.preview === 'reload' ? 1 : 0
    return 1
  }

  private animateParts(dt: number) {
    for (const part of this.project?.parts ?? []) {
      const pv = this.pivots.get(part.mesh)
      if (!pv) continue
      pv.group.position.copy(pv.basePos)
      pv.group.quaternion.copy(pv.baseQuat)
      for (const m of part.motions) {
        const env = this.envFor(m)
        const lt = (this.motionTime.get(m.id) ?? 0) + dt * env
        this.motionTime.set(m.id, lt)
        this.applyMotion(pv.group, m, lt, env)
      }
    }
  }

  private applyMotion(g: THREE.Group, m: Motion, t: number, env: number) {
    const sign = m.flip ? -1 : 1
    const axis = AXIS[m.axis]
    const rot = (rad: number, ax = axis) => g.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(ax, rad * sign))
    const move = (d: number, ax = axis) => g.position.addScaledVector(ax, d * sign)
    const s = m.speed
    const a = m.amount
    const others = (['x', 'y', 'z'] as const).filter((k) => k !== m.axis).map((k) => AXIS[k])
    const [u, v] = [others[0]!, others[1]!]
    switch (m.kind) {
      case 'spin':
        return rot(deg(s) * t)
      case 'counter-spin':
        return rot(-deg(s) * t)
      case 'rock':
        return rot(deg(a) * Math.sin(t * s * Math.PI * 2) * env)
      case 'bob':
        return move(a * Math.sin(t * s * Math.PI * 2) * env)
      case 'hover':
        move(a * 0.6 * Math.sin(t * s * Math.PI * 2) * env)
        return rot(deg(4) * Math.sin(t * s * Math.PI) * env, u)
      case 'shuttle':
        return move(a * tri(t * s) * env)
      case 'orbit': {
        const ang = t * s * Math.PI * 2
        move(a * Math.cos(ang) * env, u)
        return move(a * Math.sin(ang) * env, v)
      }
      case 'wobble':
        rot(deg(a) * Math.sin(t * s * Math.PI * 2) * env, u)
        return rot(deg(a) * 0.7 * Math.sin(t * s * Math.PI * 2 * 1.37) * env, v)
      case 'flip': {
        const n = Math.floor(t * s)
        const f = t * s - n
        return rot(Math.PI * (n + ease(f / 0.3)))
      }
      case 'tick': {
        const n = Math.floor(t * s)
        const f = (t * s - n) / Math.max(0.05, Math.min(1, 0.12 * s))
        const over = f < 1 ? ease(f) + Math.sin(Math.min(f, 1) * Math.PI) * 0.15 : 1
        return rot(deg(a) * (n + over))
      }
    }
  }

  // ------------------------------------------------------------------ efeitos
  private barrelLocal(): THREE.Vector3 {
    const w = this.project?.weapon
    return AXIS[w?.barrel ?? 'x'].clone().multiplyScalar(w?.barrelFlip ? -1 : 1)
  }

  private anchorWorld(a: Anchor): THREE.Vector3 {
    if (!this.model) return new THREE.Vector3()
    if (a.kind === 'point') return this.model.localToWorld(new THREE.Vector3(...a.at))
    if (a.kind === 'part') {
      const mesh = this.meshes.get(a.mesh)
      if (mesh) {
        mesh.geometry.computeBoundingBox()
        const c = mesh.geometry.boundingBox!.getCenter(new THREE.Vector3())
        return mesh.localToWorld(c)
      }
    }
    return this.root.localToWorld(new THREE.Vector3())
  }

  private spriteFor(e: PicturesEffect): THREE.Sprite {
    const tex = new THREE.CanvasTexture(pictureCanvas(e.picture, this.customImages.get(e.id) ?? null))
    tex.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(e.color), transparent: true, depthWrite: false })
    const sp = new THREE.Sprite(mat)
    sp.scale.setScalar(e.size)
    this.scene.add(sp)
    return sp
  }

  private state(e: Effect): FxState {
    let s = this.fx.get(e.id)
    if (!s) {
      s = { key: '', sprites: [], particles: [], tracers: [] }
      this.fx.set(e.id, s)
    }
    return s
  }

  private disposeFx(s: FxState) {
    for (const sp of [...s.sprites, ...s.particles.map((p) => p.sprite)]) {
      sp.removeFromParent()
      sp.material.map?.dispose()
      sp.material.dispose()
    }
    for (const tr of s.tracers) tr.mesh.removeFromParent()
    s.trail?.mesh.removeFromParent()
    s.sprites = []
    s.particles = []
    s.tracers = []
  }

  private burst(e: PicturesEffect) {
    if (!this.model) return
    const s = this.state(e)
    const origin = this.anchorWorld(e.anchor)
    const dir = this.barrelLocal().transformDirection(this.root.matrixWorld)
    for (let i = 0; i < e.count; i++) {
      const sp = this.spriteFor(e)
      sp.position.copy(origin)
      const rnd = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
      const vel = dir.clone().multiplyScalar(e.spread * 2).addScaledVector(rnd, e.spread)
      s.particles.push({ sprite: sp, vel, age: 0, life: e.lifetime })
    }
  }

  private shootTracer(e: TracersEffect) {
    if (!this.model) return
    const s = this.state(e)
    const origin = this.anchorWorld(e.anchor)
    const dir = this.barrelLocal().transformDirection(this.root.matrixWorld)
    const color = e.colors[Math.floor(Math.random() * e.colors.length)] ?? '#800020'
    const geo = new THREE.CylinderGeometry(e.width, e.width, 1, 6, 1, true)
    geo.rotateZ(Math.PI / 2)
    geo.translate(-0.5, 0, 0)
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.copy(origin)
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir)
    mesh.scale.set(0.001, 1, 1)
    this.scene.add(mesh)
    s.tracers.push({ mesh, dir, travelled: 0, range: Math.min(e.range, this.size * 40), speed: e.bulletSpeed * 0.25 })
  }

  private updateEffects(dt: number, t: number) {
    const effects = this.project?.effects ?? []
    for (const e of effects) {
      const s = this.state(e)
      if (e.kind === 'pictures') this.updatePictures(e, s, dt, t)
      if (e.kind === 'trail') this.updateTrail(e, s, t)
      if (e.kind === 'tracers') this.updateTracers(e, s, dt)
    }
  }

  private updatePictures(e: PicturesEffect, s: FxState, dt: number, t: number) {
    const key = [e.movement, e.count, e.picture, e.color, e.size].join('|')
    if (e.movement === 'circle') {
      if (s.key !== key || s.sprites.length !== e.count) {
        this.disposeFx(s)
        s.sprites = Array.from({ length: e.count }, () => this.spriteFor(e))
        s.key = key
      }
      const c = this.anchorWorld(e.anchor)
      const b = this.barrelLocal().transformDirection(this.root.matrixWorld)
      const u = new THREE.Vector3(0, 1, 0)
      if (Math.abs(u.dot(b)) > 0.9) u.set(0, 0, 1)
      const v = new THREE.Vector3().crossVectors(b, u).normalize()
      u.crossVectors(v, b).normalize()
      s.sprites.forEach((sp, i) => {
        const ang = deg(e.circleSpeed) * t + (i / e.count) * Math.PI * 2
        const wob = Math.sin(t * 2.3 + i) * e.wobble * e.distance * 0.3
        sp.position.copy(c).addScaledVector(u, Math.cos(ang) * (e.distance + wob)).addScaledVector(v, Math.sin(ang) * (e.distance + wob))
        sp.material.rotation = deg(e.spin) * t + i
        sp.material.opacity = e.opacity * (1 - e.flicker * Math.random())
        sp.scale.setScalar(e.size)
      })
      return
    }
    if (s.sprites.length) {
      for (const sp of s.sprites) sp.removeFromParent()
      s.sprites = []
    }
    s.key = key
    s.particles = s.particles.filter((p) => {
      p.age += dt
      if (p.age >= p.life) {
        p.sprite.removeFromParent()
        p.sprite.material.map?.dispose()
        p.sprite.material.dispose()
        return false
      }
      p.vel.y -= e.gravity * dt
      p.sprite.position.addScaledVector(p.vel, dt)
      p.sprite.material.rotation += deg(e.spin) * dt
      const fade = p.age > p.life * 0.7 ? 1 - (p.age - p.life * 0.7) / (p.life * 0.3) : 1
      p.sprite.material.opacity = e.opacity * fade
      return true
    })
  }

  private updateTrail(e: TrailEffect, s: FxState, t: number) {
    if (!s.trail) {
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat)
      mesh.frustumCulled = false
      this.scene.add(mesh)
      s.trail = { mesh, points: [] }
    }
    const tr = s.trail
    tr.points.push({ p: this.anchorWorld(e.anchor), t })
    tr.points = tr.points.filter((x) => t - x.t <= Math.max(0.05, e.length))
    const n = tr.points.length
    const pos = new Float32Array(n * 2 * 3)
    const col = new Float32Array(n * 2 * 4)
    const c0 = new THREE.Color(e.colors[0] ?? '#ECD3B5')
    const c1 = new THREE.Color(e.colors[1] ?? e.colors[0] ?? '#800020')
    const camDir = this.camera.getWorldDirection(new THREE.Vector3())
    const side = new THREE.Vector3()
    tr.points.forEach((x, i) => {
      const prev = tr.points[Math.max(0, i - 1)]!.p
      const next = tr.points[Math.min(n - 1, i + 1)]!.p
      side.subVectors(next, prev).cross(camDir).normalize()
      if (!Number.isFinite(side.x) || side.lengthSq() === 0) side.set(0, 1, 0)
      const k = n > 1 ? i / (n - 1) : 1
      const half = (e.width / 2) * (0.25 + 0.75 * k)
      pos.set([x.p.x + side.x * half, x.p.y + side.y * half, x.p.z + side.z * half, x.p.x - side.x * half, x.p.y - side.y * half, x.p.z - side.z * half], i * 6)
      const c = c1.clone().lerp(c0, k)
      col.set([c.r, c.g, c.b, k, c.r, c.g, c.b, k], i * 8)
    })
    const idx: number[] = []
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    const g = tr.mesh.geometry
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 4))
    g.setIndex(idx)
  }

  private updateTracers(e: TracersEffect, s: FxState, dt: number) {
    s.tracers = s.tracers.filter((tr) => {
      tr.travelled += tr.speed * dt
      if (tr.travelled >= tr.range) {
        tr.mesh.removeFromParent()
        tr.mesh.geometry.dispose()
        ;(tr.mesh.material as THREE.Material).dispose()
        return false
      }
      const len = Math.min(tr.travelled, e.tail * this.size * 0.25)
      tr.mesh.scale.set(Math.max(0.001, len), 1, 1)
      tr.mesh.position.addScaledVector(tr.dir, tr.speed * dt)
      return true
    })
  }
}
