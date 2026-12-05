// Viewport do Estúdio de pelúcias: manequim + pelúcia presa ao ponto do osso, seleção por clique e transformação
// no estilo do Blender (G mover, R girar, S escalar, X/Y/Z trava eixo, Enter/clique confirma, Esc/botão direito
// cancela). Com o GTA configurado, corpo e esqueleto vêm do personagem do jogo e o encaixe usa a mesma conta do
// AttachEntityToEntity (pose de bind); sem ele, manequim com pontos estimados. A animação do emote ainda muda a pose.
// O encaixe final se calibra no jogo com /<comando>_ajuste.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Attach, Vec3 } from './plushScript'
import { attachFrame, toBoneLocal, type Frame } from './plushMath'

type Anchor = 'right' | 'left' | 'chest' | 'chest_high' | 'pelvis' | 'thigh_r' | 'thigh_l' | 'head'
const BONE_ANCHOR: Record<number, Anchor> = {
  57005: 'right', 28422: 'right', 18905: 'left', 60309: 'left', 24817: 'chest', 24818: 'chest_high',
  11816: 'pelvis', 51826: 'thigh_r', 58271: 'thigh_l', 31086: 'head',
}
export type Axis = 'x' | 'y' | 'z'
type Modal = { kind: 'G' | 'R' | 'S'; axis: Axis | null; x: number; y: number; attach: Attach; scale: number }

export type ViewerEvents = {
  attach: (a: Attach) => void
  scale: (s: number) => void
  select: (mesh: string | null) => void
  hide: (mesh: string, hidden: boolean) => void
  unhideAll: () => void
  pivot: (p: Vec3 | null) => void
  reset: (what: 'pos' | 'rot') => void
  status: (text: string) => void
}

/** Eixos do GTA (X direita, Y frente, Z cima) → three (o manequim olha para +Z, com Y para cima). */
const gta = (x: number, y: number, z: number) => new THREE.Vector3(-x, z, y)
const toGta = (v: THREE.Vector3): Vec3 => [-v.x, v.z, v.y]
/** Frame nos eixos do GTA → matriz do three (C·M·C, C = troca (x, y, z) → (-x, z, y), C = C⁻¹). */
function frameMatrix(f: Frame): THREE.Matrix4 {
  const C = new THREE.Matrix4().set(-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1)
  const [a, b, c, d, e, g, h, i, j] = f.m
  const M = new THREE.Matrix4().set(a, b, c, f.o[0], d, e, g, f.o[1], h, i, j, f.o[2], 0, 0, 0, 1)
  return C.clone().multiply(M).multiply(C)
}
const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

export class PlushViewer {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100)
  private controls: OrbitControls
  private body = new THREE.Group()
  private holder = new THREE.Group() // ponto do osso + deslocamento/rotação do encaixe
  private inner = new THREE.Group() // .obj/glTF (Y cima) → eixos do jogo, escala
  private model: THREE.Object3D | null = null
  private owned = false // modelo criado aqui (pode liberar a memória); cena importada fica com a tela
  private skel: THREE.SkeletonHelper | null = null
  private boneMark = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }))
  private pivotMark = new THREE.AxesHelper(0.06)
  private box: THREE.BoxHelper | null = null
  private anchors = new Map<Anchor, THREE.Vector3>()
  private attach: Attach | null = null
  private scale = 1
  /** Ossos do personagem do jogo (pose de bind), por tag. null = manequim sem esqueleto (pontos estimados). */
  private frames: Map<number, Frame> | null = null
  private pivot: Vec3 = [0, 0, 0]
  private skip: string[] = []
  private selected: string | null = null
  private modal: Modal | null = null
  private picking = false
  private hover = false
  private down: { x: number; y: number } | null = null
  private last = { x: 0, y: 0 }
  private raf = 0
  private dirty = true
  private resize: ResizeObserver
  private textures: THREE.Texture[] = []

  constructor(private host: HTMLElement, private on: ViewerEvents) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.className = 'block h-full w-full outline-none'
    this.renderer.domElement.tabIndex = 0
    host.appendChild(this.renderer.domElement)
    this.scene.background = new THREE.Color(0x171717)
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x303030, 1.4))
    const key = new THREE.DirectionalLight(0xffffff, 1.3)
    key.position.set(1.5, 2, 3)
    this.scene.add(key, this.body, this.holder)
    this.holder.add(this.inner)
    this.inner.rotation.y = Math.PI // .obj (Y cima) → GTA (x, -z, y) → three (-X, Z, Y) = (-x, y, -z)
    this.boneMark.renderOrder = 10
    this.boneMark.visible = false
    this.pivotMark.visible = false
    this.scene.add(this.boneMark)
    this.holder.add(this.pivotMark)
    const grid = new THREE.GridHelper(2, 20, 0x404040, 0x262626)
    grid.position.y = -1
    this.scene.add(grid)
    this.camera.position.set(0.4, 0.4, 2.6)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(0, 0.1, 0)
    this.controls.addEventListener('change', () => { this.dirty = true })
    const d = this.defaults()
    for (const k of Object.keys(d) as Anchor[]) this.anchors.set(k, d[k])
    const el = this.renderer.domElement
    el.addEventListener('pointerdown', this.onDown)
    el.addEventListener('pointerup', this.onUp)
    el.addEventListener('pointermove', this.onMove)
    el.addEventListener('pointerenter', () => { this.hover = true })
    el.addEventListener('pointerleave', () => { this.hover = false })
    el.addEventListener('contextmenu', (e) => { if (this.modal) e.preventDefault() })
    window.addEventListener('keydown', this.onKey)
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.fit()
    const loop = () => { this.raf = requestAnimationFrame(loop); if (!this.dirty) return; this.dirty = false; this.box?.update(); this.renderer.render(this.scene, this.camera) }
    loop()
  }

  private defaults(): Record<Anchor, THREE.Vector3> {
    return {
      right: new THREE.Vector3(-0.55, -0.15, 0), left: new THREE.Vector3(0.55, -0.15, 0), chest: new THREE.Vector3(0, 0.42, 0.08),
      chest_high: new THREE.Vector3(0, 0.5, 0.08), pelvis: new THREE.Vector3(0, 0.02, 0), thigh_r: new THREE.Vector3(-0.1, -0.1, 0),
      thigh_l: new THREE.Vector3(0.1, -0.1, 0), head: new THREE.Vector3(0, 0.68, 0.02),
    }
  }

  private fit() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.dirty = true
  }

  /** Manequim (OBJ do VELLUM). Pontos dos ossos estimados pela forma do corpo (não há esqueleto no manequim). */
  loadBody(objText: string) {
    this.body.clear()
    const obj = new OBJLoader().parse(objText)
    const mat = new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.85, transparent: true, opacity: 0.5, depthWrite: false })
    const box = new THREE.Box3().setFromObject(obj)
    const right: THREE.Vector3[] = [], left: THREE.Vector3[] = []
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      o.material = mat
      o.renderOrder = -1
      const p = o.geometry.getAttribute('position')
      for (let i = 0; i < p.count; i += 3) {
        const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i))
        if (v.x < box.min.x * 0.92) right.push(v)
        if (v.x > box.max.x * 0.92) left.push(v)
      }
    })
    const mean = (vs: THREE.Vector3[], d: THREE.Vector3) => (vs.length ? vs.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(vs.length) : d)
    const y = (f: number) => box.min.y + (box.max.y - box.min.y) * f
    const d = this.defaults()
    this.anchors.set('right', mean(right, d.right))
    this.anchors.set('left', mean(left, d.left))
    this.anchors.set('chest', new THREE.Vector3(0, y(0.78), 0.08))
    this.anchors.set('chest_high', new THREE.Vector3(0, y(0.83), 0.08))
    this.anchors.set('pelvis', new THREE.Vector3(0, y(0.55), 0))
    this.anchors.set('thigh_r', new THREE.Vector3(-0.1, y(0.5), 0))
    this.anchors.set('thigh_l', new THREE.Vector3(0.1, y(0.5), 0))
    this.anchors.set('head', new THREE.Vector3(0, y(0.93), 0.02))
    this.body.add(obj)
    if (this.attach) this.setAttach(this.attach)
    this.dirty = true
  }

  private place(obj: THREE.Object3D | null, owned: boolean) {
    if (this.model) {
      this.inner.remove(this.model)
      if (this.owned) this.model.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
    }
    for (const t of this.textures) t.dispose()
    this.textures = []
    this.skel?.removeFromParent(); this.skel?.dispose(); this.skel = null
    this.box?.removeFromParent(); this.box = null
    this.selected = null
    this.model = obj
    this.owned = owned
    if (obj) {
      this.inner.add(obj)
      if (obj.getObjectByProperty('isBone', true)) { this.skel = new THREE.SkeletonHelper(obj); this.scene.add(this.skel) }
    }
    this.applySkip()
    this.applyPivot()
    this.dirty = true
  }

  /** Pelúcia a partir do .obj (Y para cima, como o Blender exporta). */
  showObj(objText: string, images: Map<string, Uint8Array>, mapOf: (material: string) => string | null) {
    if (!objText) return this.place(null, true)
    const obj = new OBJLoader().parse(objText)
    const cache = new Map<string, THREE.Material>()
    const matFor = (name: string) => {
      const hit = cache.get(name)
      if (hit) return hit
      const file = mapOf(name)
      const bytes = file ? images.get(file) : undefined
      const mat = new THREE.MeshStandardMaterial({ color: bytes ? 0xffffff : 0xd8c8b8, roughness: 0.9 })
      if (bytes) {
        const url = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer]))
        const tex = new THREE.TextureLoader().load(url, () => { URL.revokeObjectURL(url); this.dirty = true })
        tex.colorSpace = THREE.SRGBColorSpace
        this.textures.push(tex)
        mat.map = tex
      }
      cache.set(name, mat)
      return mat
    }
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const names = Array.isArray(o.material) ? o.material.map((x) => x.name) : [o.material.name]
      o.material = Array.isArray(o.material) ? names.map(matFor) : matFor(names[0]!)
    })
    this.place(obj, true)
  }

  /** Cena importada (glb/fbx/ydd): fica com a tela, não é liberada aqui. */
  showScene(obj: THREE.Object3D | null) { this.place(obj, false) }

  setSkip(skip: readonly string[]) { this.skip = [...skip]; this.applySkip() }
  private applySkip() {
    this.model?.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.visible = !this.skip.includes(o.name) })
    this.dirty = true
  }

  setScale(s: number) { this.scale = s; this.inner.scale.setScalar(s); this.applyPivot() }
  setPivot(p: Vec3 | null) { this.pivot = p ?? [0, 0, 0]; this.applyPivot() }
  private applyPivot() {
    // O pivô (no espaço do modelo) vira a origem: é o ponto que fica no osso.
    if (this.model) this.model.position.set(-this.pivot[0], -this.pivot[1], -this.pivot[2])
    this.pivotMark.visible = this.pivot.some((v) => v !== 0)
    this.dirty = true
  }

  /** Esqueleto do personagem do jogo: com ele o encaixe usa o espaço do osso, igual ao AttachEntityToEntity. */
  setSkeleton(frames: Map<number, Frame> | null) {
    this.frames = frames && frames.size ? frames : null
    if (this.attach) this.setAttach(this.attach)
  }
  get exact(): boolean { return !!this.frames && !!this.attach && this.frames.has(this.attach.bone) }

  /** Corpo do personagem do jogo (glb do CodeWalker: (x, y, z) do GTA → (x, z, -y); girado 180° = eixos desta prévia). */
  async loadGameBody(glbs: ArrayBuffer[]) {
    const group = new THREE.Group()
    group.rotation.y = Math.PI
    const mat = new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.85, transparent: true, opacity: 0.5, depthWrite: false })
    for (const glb of glbs) {
      const g = await new GLTFLoader().parseAsync(glb.slice(0), '')
      g.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = mat; o.renderOrder = -1 } })
      group.add(g.scene)
    }
    if (!group.children.length) return
    this.body.clear()
    this.body.add(group)
    this.dirty = true
  }

  setAttach(a: Attach) {
    this.attach = a
    const frame = this.frames?.get(a.bone)
    if (frame) {
      // Mesma conta do jogo: osso · deslocamento (metros, eixos do osso) · rotação (ordem 2).
      frameMatrix(attachFrame(frame, a.pos, a.rot)).decompose(this.holder.position, this.holder.quaternion, new THREE.Vector3())
      this.dirty = true
      return
    }
    const anchor = this.anchors.get(BONE_ANCHOR[a.bone] ?? 'right') ?? new THREE.Vector3()
    this.holder.position.copy(anchor).add(gta(a.pos[0], a.pos[1], a.pos[2]))
    const r = a.rot.map((d) => THREE.MathUtils.degToRad(d)) as Vec3
    this.holder.quaternion.copy(new THREE.Quaternion()
      .setFromAxisAngle(gta(0, 0, 1), r[2])
      .multiply(new THREE.Quaternion().setFromAxisAngle(gta(0, 1, 0), r[1]))
      .multiply(new THREE.Quaternion().setFromAxisAngle(gta(1, 0, 0), r[0])))
    this.dirty = true
  }

  /** Ossos da pelúcia importada (glb/fbx com esqueleto). */
  bones(): string[] {
    const out: string[] = []
    this.model?.traverse((o) => { if ((o as THREE.Bone).isBone) out.push(o.name || `osso_${out.length}`) })
    return out
  }
  showBone(name: string | null) {
    const b = name ? this.model?.getObjectByName(name) : null
    this.boneMark.visible = !!b
    if (b) { b.updateWorldMatrix(true, false); this.boneMark.position.setFromMatrixPosition(b.matrixWorld) }
    this.dirty = true
  }
  /** Posição do osso no espaço do modelo (para usar como pivô). */
  boneLocal(name: string): Vec3 | null {
    const b = this.model?.getObjectByName(name)
    if (!b || !this.model) return null
    this.model.updateWorldMatrix(true, true)
    const p = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld)
    this.model.worldToLocal(p)
    return [p.x + this.pivot[0], p.y + this.pivot[1], p.z + this.pivot[2]]
  }
  setSkeletonVisible(v: boolean) { if (this.skel) { this.skel.visible = v; this.dirty = true } }

  select(name: string | null) {
    this.selected = name
    this.box?.removeFromParent()
    this.box = null
    const m = name ? this.model?.getObjectByName(name) : null
    if (m) { this.box = new THREE.BoxHelper(m, 0xffffff); this.scene.add(this.box) }
    this.dirty = true
  }

  pickPivot() { this.picking = true; this.on.status('Clique na pelúcia para marcar o pivô · Esc cancela') }

  frame() {
    const target = this.model ? new THREE.Box3().setFromObject(this.model) : new THREE.Box3().setFromObject(this.body)
    if (target.isEmpty()) return
    const c = target.getCenter(new THREE.Vector3())
    const r = Math.max(0.15, target.getSize(new THREE.Vector3()).length())
    const dir = this.camera.position.clone().sub(this.controls.target).normalize()
    this.controls.target.copy(c)
    this.camera.position.copy(c).addScaledVector(dir, r * 1.8)
    this.controls.update()
    this.dirty = true
  }

  view(kind: 'front' | 'side' | 'top') {
    const t = this.controls.target
    const d = this.camera.position.distanceTo(t)
    const dir = kind === 'front' ? new THREE.Vector3(0, 0, 1) : kind === 'side' ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 1, 0.0001)
    this.camera.position.copy(t).addScaledVector(dir, d)
    this.controls.update()
    this.dirty = true
  }

  /** Tamanho da pelúcia (m), para conferir a escala contra o manequim. */
  size(): THREE.Vector3 {
    const b = this.model ? new THREE.Box3().setFromObject(this.model) : new THREE.Box3()
    return b.isEmpty() ? new THREE.Vector3() : b.getSize(new THREE.Vector3())
  }

  private meshes(): THREE.Mesh[] {
    const out: THREE.Mesh[] = []
    this.model?.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible) out.push(o as THREE.Mesh) })
    return out
  }
  private ray(x: number, y: number) {
    const r = this.renderer.domElement.getBoundingClientRect()
    const rc = new THREE.Raycaster()
    rc.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera)
    return rc.intersectObjects(this.meshes(), false)[0]
  }

  private onDown = (e: PointerEvent) => {
    this.renderer.domElement.focus()
    if (this.modal) {
      e.preventDefault()
      if (e.button === 0) this.endModal(true)
      else if (e.button === 2) this.endModal(false)
      return
    }
    this.down = { x: e.clientX, y: e.clientY }
  }
  private onUp = (e: PointerEvent) => {
    if (!this.down || e.button !== 0 || Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 4) { this.down = null; return }
    this.down = null
    const hit = this.ray(e.clientX, e.clientY)
    if (this.picking) {
      this.picking = false
      if (hit && this.model) {
        const p = this.model.worldToLocal(hit.point.clone())
        this.on.pivot([p.x + this.pivot[0], p.y + this.pivot[1], p.z + this.pivot[2]])
        this.on.status('Pivô marcado: este ponto fica no osso')
      } else this.on.status('')
      return
    }
    const name = hit?.object.name ?? null
    this.select(name)
    this.on.select(name)
  }
  private onMove = (e: PointerEvent) => {
    this.last = { x: e.clientX, y: e.clientY } // G/R/S começam da posição atual do mouse
    const m = this.modal
    if (!m || !this.attach) return
    const dx = e.clientX - m.x, dy = e.clientY - m.y
    if (m.kind === 'G') {
      const dist = this.camera.position.distanceTo(this.holder.getWorldPosition(new THREE.Vector3()))
      const f = (dist * 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / Math.max(1, this.renderer.domElement.clientHeight)
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0)
      const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1)
      const w = right.multiplyScalar(dx * f).add(up.multiplyScalar(-dy * f))
      // Com esqueleto, a posição do encaixe é nos eixos do osso (é o que o AttachEntityToEntity recebe).
      const bone = this.frames?.get(m.attach.bone)
      const dl = bone ? toBoneLocal(bone, toGta(w)) : toGta(w)
      if (m.axis) { const k = { x: 0, y: 1, z: 2 }[m.axis]; for (let i = 0; i < 3; i++) if (i !== k) dl[i] = 0 }
      const pos = m.attach.pos.map((v, i) => Math.round((v + dl[i]!) * 1000) / 1000) as Vec3
      this.on.attach({ ...m.attach, pos })
      this.on.status(`Mover${m.axis ? ` · eixo ${m.axis.toUpperCase()}` : ''} · ${pos.map((v) => v.toFixed(3)).join(' ')} · Enter/clique confirma · Esc cancela`)
    } else if (m.kind === 'R') {
      const k = ({ x: 0, y: 1, z: 2 } as const)[m.axis ?? 'z']
      const rot = [...m.attach.rot] as Vec3
      rot[k] = Math.round((rot[k]! + dx * 0.5) * 10) / 10
      this.on.attach({ ...m.attach, rot })
      this.on.status(`Girar · eixo ${(m.axis ?? 'z').toUpperCase()} · ${rot.map((v) => v.toFixed(1)).join(' ')}° · X/Y/Z troca o eixo`)
    } else {
      const s = Math.min(20, Math.max(0.02, m.scale * Math.exp(dx * 0.005)))
      this.on.scale(Math.round(s * 1000) / 1000)
      this.on.status(`Escalar · ${s.toFixed(3)}× · tamanho ${this.size().toArray().map((v) => v.toFixed(2)).join(' × ')} m`)
    }
  }
  private startModal(kind: Modal['kind'], x: number, y: number) {
    if (!this.attach || !this.model) return
    this.modal = { kind, axis: null, x, y, attach: structuredClone(this.attach), scale: this.scale }
    this.controls.enabled = false
    this.on.status(kind === 'G' ? 'Mover · mexa o mouse · X/Y/Z trava eixo' : kind === 'R' ? 'Girar · mexa o mouse · X/Y/Z escolhe o eixo' : 'Escalar · mexa o mouse para os lados')
  }
  private endModal(ok: boolean) {
    const m = this.modal
    if (!m) return
    this.modal = null
    this.controls.enabled = true
    if (!ok) { this.on.attach(m.attach); this.on.scale(m.scale) }
    this.on.status(ok ? '' : 'Cancelado')
  }
  private onKey = (e: KeyboardEvent) => {
    if (isTyping(e.target) || e.ctrlKey || e.metaKey) return
    if (!this.hover && document.activeElement !== this.renderer.domElement && !this.modal) return
    const k = e.key.toLowerCase()
    const take = () => { e.preventDefault(); e.stopPropagation() }
    if (this.modal) {
      if (k === 'escape') { take(); this.endModal(false) } else if (k === 'enter') { take(); this.endModal(true) } else if (k === 'x' || k === 'y' || k === 'z') { take(); this.modal.axis = this.modal.axis === k ? null : k }
      return
    }
    if (k === 'escape') { take(); this.picking = false; this.select(null); this.on.select(null); this.on.status(''); return }
    if (e.altKey) {
      if (k === 'g') { take(); this.on.reset('pos') } else if (k === 'r') { take(); this.on.reset('rot') } else if (k === 's') { take(); this.on.scale(1) } else if (k === 'h') { take(); this.on.unhideAll() } else if (k === 'p') { take(); this.on.pivot(null) }
      return
    }
    if (k === 'g' || k === 'r' || k === 's') { take(); this.startModal(k.toUpperCase() as Modal['kind'], this.last.x, this.last.y); return }
    if (k === 'f') { take(); this.frame() } else if (k === 'h' && this.selected) { take(); this.on.hide(this.selected, true); this.select(null); this.on.select(null) } else if (k === 'p') { take(); this.pickPivot() } else if (k === '1') { take(); this.view('front') } else if (k === '3') { take(); this.view('side') } else if (k === '7') { take(); this.view('top') }
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('keydown', this.onKey)
    this.resize.disconnect()
    this.place(null, false)
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}

/** Atalhos mostrados na lateral (o viewport só escuta com o mouse em cima ou com foco, nunca dentro de campos). */
export const SHORTCUTS: ReadonlyArray<[string, string]> = [
  ['Clique', 'Seleciona a malha'],
  ['G', 'Mover o encaixe'],
  ['R', 'Girar o encaixe'],
  ['S', 'Escalar o modelo'],
  ['X / Y / Z', 'Trava o eixo (durante G/R)'],
  ['Enter · clique', 'Confirma'],
  ['Esc · botão direito', 'Cancela'],
  ['Alt+G / Alt+R / Alt+S', 'Volta posição / rotação / escala'],
  ['F', 'Enquadra a pelúcia'],
  ['H / Alt+H', 'Oculta a malha / mostra todas'],
  ['P / Alt+P', 'Marca o pivô no clique / tira o pivô'],
  ['1 / 3 / 7', 'Vista de frente / lado / cima'],
  ['Arrastar · roda', 'Gira a câmera · zoom'],
]
