// Viewport 3D do Gun Animator: carrega a arma, anima peças, desenha efeitos e simula estados (andar, atirar...).
// Tudo roda localmente no WebView; nada sai do PC.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { TransformControls, type TransformControlsMode } from 'three/examples/jsm/controls/TransformControls.js'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { pictureCanvas } from '../../animator/pictures'
import type { Anchor, Attachment, Axis, Effect, MaterialOverride, Motion, PartConfig, PicturesEffect, Project, TracersEffect, TrailEffect, Vec3 } from '../../animator/types'
import { applyVertexCommand, VertexHistory, type VertexChange, type VertexPosition } from '../scene/vertexHistory'
import { indicesInRect, nearestTriangleVertex } from '../scene/vertexSelection'
import { exportGlb as serializeGlb } from './exportGlb'
import { sampleTrack } from '../../animator/timeline'

export type ModelInfo = { name: string; triangles: number; materials: number; parts: string[]; materialNames: string[] }
export type PreviewState = 'idle' | 'walk' | 'sprint' | 'turn' | 'aim' | 'fire' | 'reload' | 'jolt'
export type ViewOptions = { partColours: boolean; grid: boolean; partsOnly: boolean; sockets?: boolean }

/** Pontos de encaixe da arma no GTA: cano, mira, empunhadura, pente, supressor, lanterna. */
export const SOCKET_RE = /^(gun_muzzle|gun_root|wapscop|wapgrip|wapclip|wapsupp|wapflshlasr)(_?\d+)?$/i
export type RenderMode = 'solid' | 'wireframe' | 'material' | 'bones'
export type VertexEditState = { count: number; mesh: string | null; canUndo: boolean; canRedo: boolean }
export type PickHandler = (hit: { mesh: string; point: Vec3 } | null) => void

const AXIS: Record<Axis, THREE.Vector3> = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }
const deg = THREE.MathUtils.degToRad
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3))
const tri = (x: number) => 1 - 4 * Math.abs(Math.round(x - 0.25) - (x - 0.25))

type Pivot = { group: THREE.Group; basePos: THREE.Vector3; baseQuat: THREE.Quaternion; key: string }
/** Peça com movimento, em coordenadas do modelo (Y cima), pose de repouso: o export acha a malha no .ydr por isso. */
export type PartInfo = { pivot: [number, number, number]; center: [number, number, number]; size: [number, number, number]; verts: number }
type Particle = { sprite: THREE.Sprite; vel: THREE.Vector3; age: number; life: number }
type Tracer = { mesh: THREE.Mesh; dir: THREE.Vector3; travelled: number; range: number; speed: number }
type FxState = {
  key: string
  sprites: THREE.Sprite[]
  models: THREE.Object3D[]
  particles: Particle[]
  trail?: { mesh: THREE.Mesh; points: Array<{ p: THREE.Vector3; t: number }> }
  tracers: Tracer[]
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(40, 1, 0.01, 200)
  private controls: OrbitControls
  private grid = new THREE.GridHelper(4, 40, 0xffffff, 0x2a1418)
  private root = new THREE.Group()
  private model: THREE.Object3D | null = null
  /** Marcadores dos pontos de encaixe (fora do modelo: não vão no export). */
  private socketGroup = new THREE.Group()
  private socketLinks: Array<{ node: THREE.Object3D; marker: THREE.Object3D }> = []
  private meshes = new Map<string, THREE.Mesh>()
  private originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
  private renderMaterials = new Set<THREE.Material>()
  private pivots = new Map<string, Pivot>()
  private bones: THREE.SkeletonHelper[] = []
  private vertexHelpers = new Map<string, THREE.Points>()
  private selectedVertices = new Map<string, Set<number>>()
  private positionsByMesh = new Map<string, Float32Array>()
  private vertexHistory = new VertexHistory()
  private vertexEditMode = false
  private editable = false
  private renderMode: RenderMode = 'material'
  private vertexGizmo: TransformControls
  private objectGizmo: TransformControls
  private gizmoTarget: string | null = null
  private vertexProxy = new THREE.Object3D()
  private transformSnapshot: Array<{ mesh: THREE.Mesh; index: number; before: VertexPosition; world: THREE.Vector3 }> | null = null
  private transformStart: THREE.Matrix4 | null = null
  private selectionBox: HTMLDivElement
  private selectedMesh: string | null = null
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
  private effectObjects = new Map<string, THREE.Object3D>()
  private resize: ResizeObserver
  private raf = 0
  private size = 1
  private active = true
  private attachObjs = new Map<string, { obj: THREE.Object3D; key: string }>()
  private attachPreviews = new Map<string, THREE.Object3D>()
  private texCache = new Map<string, THREE.Texture>()
  private scrolling: Array<{ tex: THREE.Texture; u: number; v: number }> = []
  private timelineFrame: number | null = null
  private timelineTouched = new Set<string>()
  placing = false
  onPick: PickHandler = () => {}
  /** Gizmo de objeto soltou: pose do anexo relativa ao ponto de encaixe (graus). */
  onAttachmentPose: (id: string, pose: { pos: Vec3; rot: Vec3; scale: Vec3 }) => void = () => {}
  onVertexEditChange: (state: VertexEditState) => void = () => {}

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.setClearColor(0x171717)
    host.appendChild(this.renderer.domElement)
    this.renderer.domElement.className = 'block h-full w-full'

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.fog = new THREE.Fog(0x050203, 6, 14)
    const key = new THREE.DirectionalLight(0xfff1e0, 1.6)
    key.position.set(3, 4, 2)
    const rim = new THREE.DirectionalLight(0xffffff, 2.2)
    rim.position.set(-3, 1.5, -2.5)
    this.scene.add(new THREE.HemisphereLight(0xecd3b5, 0x120406, 0.35), key, rim, this.grid, this.root)
    ;(this.grid.material as THREE.Material).transparent = true
    ;(this.grid.material as THREE.Material).opacity = 0.5

    this.camera.position.set(1.4, 0.6, 1.6)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    // Padrão Blender/DCC no Edit Mode: esquerdo só seleciona/gizmo; meio orbita; direito pan.
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    }
    this.vertexGizmo = new TransformControls(this.camera, this.renderer.domElement)
    this.vertexGizmo.enabled = false
    this.vertexGizmo.addEventListener('dragging-changed', (event) => {
      this.controls.enabled = !event.value
      if (event.value) this.beginVertexTransform()
      else this.finishVertexTransform()
    })
    this.vertexGizmo.addEventListener('objectChange', this.previewVertexTransform)
    this.scene.add(this.vertexGizmo.getHelper(), this.vertexProxy)
    this.socketGroup.renderOrder = 999
    this.scene.add(this.socketGroup)
    this.objectGizmo = new TransformControls(this.camera, this.renderer.domElement)
    this.objectGizmo.enabled = false
    this.objectGizmo.addEventListener('dragging-changed', (event) => {
      this.controls.enabled = !event.value
      if (!event.value) this.emitAttachmentPose()
    })
    this.scene.add(this.objectGizmo.getHelper())
    this.selectionBox = document.createElement('div')
    this.selectionBox.className = 'pointer-events-none absolute hidden border border-sand bg-sand/10'
    this.selectionBox.style.zIndex = '10'
    host.appendChild(this.selectionBox)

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
    this.vertexGizmo.detach()
    this.vertexGizmo.dispose()
    this.objectGizmo.detach()
    this.objectGizmo.dispose()
    this.clearVertexHelpers()
    this.clearBones()
    this.renderer.dispose()
    this.renderer.domElement.remove()
    this.selectionBox.remove()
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
    const editable = ext === 'glb' || ext === 'gltf'
    let model: THREE.Object3D
    if (ext === 'fbx') model = new FBXLoader().parse(buffer, '')
    else if (ext === 'obj') model = new OBJLoader().parse(new TextDecoder().decode(buffer))
    else model = (await new GLTFLoader().parseAsync(buffer, '')).scene
    this.clearModel()
    this.editable = editable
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
      const position = g.getAttribute('position')
      if (this.editable) {
        if (!position || position.itemSize !== 3 || position instanceof THREE.InterleavedBufferAttribute || !(position.array instanceof Float32Array)) {
          this.editable = false
        } else {
          this.positionsByMesh.set(n, position.array)
        }
      }
      triangles += (g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        materials.add(m.uuid)
        if (!m.name) m.name = `material_${materials.size}`
        matNames.add(m.name)
      }
    })
    if (!this.editable) this.positionsByMesh.clear()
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
    this.syncBones()
    if (this.vertexEditMode) this.syncVertexHelpers()
    if (this.project) this.applyProject(this.project)
    this.syncSockets()
    return { name, triangles: Math.round(triangles), materials: materials.size, parts: [...this.meshes.keys()], materialNames: [...matNames] }
  }

  private clearModel() {
    for (const s of this.fx.values()) this.disposeFx(s)
    this.fx.clear()
    this.clearVertexHelpers()
    this.clearBones()
    this.disposeRenderMaterials()
    this.vertexHistory.clear()
    this.selectedVertices.clear()
    this.positionsByMesh.clear()
    this.selectedMesh = null
    this.vertexEditMode = false
    this.vertexGizmo.enabled = false
    this.vertexGizmo.detach()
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
    this.syncSockets()
    this.applyMaterials()
    this.updateVertexHelpers()
  }

  setRenderMode(mode: RenderMode) {
    this.renderMode = mode
    this.applyMaterials()
    this.syncBones()
  }

  /** Pontos de encaixe reais do modelo aberto (nós/ossos com nome do GTA). Sem nome certo, não aparece. */
  socketNames(): string[] {
    const out: string[] = []
    this.model?.traverse((o) => { if (SOCKET_RE.test(o.name)) out.push(o.name) })
    return out
  }

  private syncSockets() {
    for (const l of this.socketLinks) l.marker.traverse((o) => { const m = o as THREE.Sprite; if (m.isSprite) { (m.material as THREE.SpriteMaterial).map?.dispose(); (m.material as THREE.SpriteMaterial).dispose() } })
    this.socketGroup.clear()
    this.socketLinks = []
    if (!this.view.sockets || !this.model) return
    const size = new THREE.Box3().setFromObject(this.model).getSize(new THREE.Vector3()).length() || 1
    this.model.traverse((node) => {
      if (!SOCKET_RE.test(node.name)) return
      const marker = new THREE.Group()
      const axes = new THREE.AxesHelper(size * 0.06)
      ;(axes.material as THREE.Material).depthTest = false
      marker.add(axes)
      const label = socketLabel(node.name, size)
      label.position.y = size * 0.035
      marker.add(label)
      this.socketGroup.add(marker)
      this.socketLinks.push({ node, marker })
    })
  }

  /** Nomes dos ossos do modelo aberto (glTF com esqueleto). */
  boneNames(): string[] {
    const out: string[] = []
    this.model?.traverse((o) => { if ((o as THREE.Bone).isBone) out.push(o.name || '(sem nome)') })
    return out
  }

  hasRigging() {
    return this.bones.length > 0
  }

  canEditVertices() {
    return this.editable && this.positionsByMesh.size > 0
  }

  isVertexEditMode() {
    return this.vertexEditMode
  }

  vertexEditState(): VertexEditState {
    return {
      count: this.selectedVertexCount(),
      mesh: this.selectedMesh,
      canUndo: this.vertexHistory.canUndo,
      canRedo: this.vertexHistory.canRedo,
    }
  }

  setVertexEditMode(enabled: boolean) {
    if (enabled && !this.canEditVertices()) return false
    this.vertexEditMode = enabled
    if (!enabled) {
      this.selectedVertices.clear()
      this.selectedMesh = null
      this.setSelected(null)
      this.vertexGizmo.enabled = false
      this.vertexGizmo.detach()
      this.selectionBox.classList.add('hidden')
      // Fora do Edit Mode o esquerdo volta a orbitar.
      this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE
      this.controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY
      this.controls.enabled = true
    } else {
      // Edit Mode: esquerdo exclusivo para seleção e gizmo; meio orbita; direito pan.
      this.controls.mouseButtons.LEFT = null as unknown as THREE.MOUSE
      this.controls.mouseButtons.MIDDLE = THREE.MOUSE.ROTATE
      this.syncVertexHelpers()
      this.refreshVertexGizmo()
    }
    this.updateVertexHelpers()
    this.emitVertexEditState()
    return true
  }

  setVertexTransformMode(mode: TransformControlsMode) {
    this.vertexGizmo.setMode(mode)
  }

  undoVertices() {
    const command = this.vertexHistory.undo()
    if (!command) return false
    applyVertexCommand(this.positionsByMesh, command.changes, 'before')
    this.refreshEditedMeshes(command.changes)
    return true
  }

  redoVertices() {
    const command = this.vertexHistory.redo()
    if (!command) return false
    applyVertexCommand(this.positionsByMesh, command.changes, 'after')
    this.refreshEditedMeshes(command.changes)
    return true
  }

  async exportGlb() {
    if (!this.model) throw new Error('Abra um modelo antes de exportar.')
    const previousMode = this.renderMode
    const previousPartColours = this.view.partColours
    this.renderMode = 'material'
    this.view = { ...this.view, partColours: false }
    this.applyMaterials()
    try {
      const clone = cloneSkeleton(this.model)
      const temporaryAttachments: THREE.Object3D[] = []
      clone.traverse((object) => {
        if (object.name.startsWith('attach:')) temporaryAttachments.push(object)
      })
      for (const attachment of temporaryAttachments) attachment.removeFromParent()
      for (const [name, pivot] of this.pivots) {
        const group = clone.getObjectByName(`pivot:${name}`)
        if (group) {
          group.position.copy(pivot.basePos)
          group.quaternion.copy(pivot.baseQuat)
          group.scale.set(1, 1, 1)
        }
      }
      clone.updateMatrixWorld(true)
      return await serializeGlb(clone)
    } finally {
      this.renderMode = previousMode
      this.view = { ...this.view, partColours: previousPartColours }
      this.applyMaterials()
      this.syncBones()
    }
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

  private syncBones() {
    this.clearBones()
    if (!this.model) return
    this.model.traverse((object) => {
      const skinned = object as THREE.SkinnedMesh
      if (!skinned.isSkinnedMesh || !skinned.skeleton.bones.length) return
      const helper = new THREE.SkeletonHelper(skinned)
      helper.visible = this.renderMode === 'bones'
      this.bones.push(helper)
      this.scene.add(helper)
    })
  }

  private clearBones() {
    for (const helper of this.bones) {
      helper.removeFromParent()
      helper.geometry.dispose()
      const materials = Array.isArray(helper.material) ? helper.material : [helper.material]
      for (const material of materials) material.dispose()
    }
    this.bones = []
  }

  private disposeRenderMaterials() {
    for (const material of this.renderMaterials) material.dispose()
    this.renderMaterials.clear()
  }

  private syncVertexHelpers() {
    if (!this.vertexEditMode || !this.model) {
      for (const helper of this.vertexHelpers.values()) helper.visible = false
      return
    }
    for (const [name, mesh] of this.meshes) {
      const positions = this.positionsByMesh.get(name)
      if (!positions) continue
      let helper = this.vertexHelpers.get(name)
      if (!helper) {
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions.length), 3))
        geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(positions.length), 3))
        const material = new THREE.PointsMaterial({
          size: Math.max(this.size * 0.008, 0.006),
          sizeAttenuation: true,
          vertexColors: true,
          depthTest: false,
        })
        helper = new THREE.Points(geometry, material)
        helper.frustumCulled = false
        helper.matrixAutoUpdate = false
        helper.renderOrder = 2
        this.vertexHelpers.set(name, helper)
        this.scene.add(helper)
      }
      helper.visible = mesh.visible
      helper.matrix.copy(mesh.matrixWorld)
      helper.matrixWorldNeedsUpdate = true
    }
    this.updateVertexHelpers()
  }

  private clearVertexHelpers() {
    for (const helper of this.vertexHelpers.values()) {
      helper.removeFromParent()
      helper.geometry.dispose()
      const materials = Array.isArray(helper.material) ? helper.material : [helper.material]
      for (const material of materials) material.dispose()
    }
    this.vertexHelpers.clear()
  }

  private updateVertexHelpers() {
    for (const [name, helper] of this.vertexHelpers) {
      const positions = this.positionsByMesh.get(name)
      const mesh = this.meshes.get(name)
      if (!positions || !mesh) continue
      const positionAttribute = helper.geometry.getAttribute('position') as THREE.BufferAttribute
      const colorAttribute = helper.geometry.getAttribute('color') as THREE.BufferAttribute
      positionAttribute.array.set(positions)
      positionAttribute.needsUpdate = true
      const selected = this.selectedVertices.get(name)
      const normalColor = new THREE.Color(0xe9e9e9)
      const selectedColor = new THREE.Color(0xecd3b5)
      for (let index = 0; index < positions.length / 3; index++) {
        const color = selected?.has(index) ? selectedColor : normalColor
        colorAttribute.setXYZ(index, color.r, color.g, color.b)
      }
      colorAttribute.needsUpdate = true
      helper.visible = this.vertexEditMode && mesh.visible
      mesh.updateMatrixWorld(true)
      helper.matrix.copy(mesh.matrixWorld)
      helper.matrixWorldNeedsUpdate = true
    }
  }

  private updateVertexHelperMatrices() {
    for (const [name, helper] of this.vertexHelpers) {
      const mesh = this.meshes.get(name)
      if (!mesh) continue
      helper.matrix.copy(mesh.matrixWorld)
      helper.matrixWorldNeedsUpdate = true
    }
  }

  private selectedVertexCount() {
    let count = 0
    for (const indices of this.selectedVertices.values()) count += indices.size
    return count
  }

  private emitVertexEditState() {
    this.onVertexEditChange({
      count: this.selectedVertexCount(),
      mesh: this.selectedMesh,
      canUndo: this.vertexHistory.canUndo,
      canRedo: this.vertexHistory.canRedo,
    })
  }

  private refreshVertexGizmo() {
    const points: THREE.Vector3[] = []
    this.model?.updateMatrixWorld(true)
    for (const [name, indices] of this.selectedVertices) {
      const mesh = this.meshes.get(name)
      const positions = this.positionsByMesh.get(name)
      if (!mesh || !positions) continue
      for (const index of indices) {
        const offset = index * 3
        const point = new THREE.Vector3(positions[offset]!, positions[offset + 1]!, positions[offset + 2]!)
        points.push(mesh.localToWorld(point))
      }
    }
    if (!points.length) {
      this.vertexGizmo.detach()
      this.vertexGizmo.enabled = false
      this.emitVertexEditState()
      return
    }
    const center = points.reduce((sum, point) => sum.add(point), new THREE.Vector3()).multiplyScalar(1 / points.length)
    this.vertexProxy.position.copy(center)
    this.vertexProxy.quaternion.identity()
    this.vertexProxy.scale.set(1, 1, 1)
    this.vertexProxy.updateMatrixWorld(true)
    this.vertexGizmo.attach(this.vertexProxy)
    this.vertexGizmo.setSize(Math.max(0.65, this.size * 0.16))
    this.vertexGizmo.enabled = this.vertexEditMode
    this.emitVertexEditState()
  }

  private selectVertexAt(ndc: THREE.Vector2, additive: boolean) {
    if (!this.model) return
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(ndc, this.camera)
    const hit = raycaster.intersectObjects([...this.meshes.values()].filter((mesh) => mesh.visible), false)[0]
    if (!hit || hit.faceIndex === undefined || hit.faceIndex === null) {
      if (!additive) this.selectedVertices.clear()
      this.selectedMesh = null
      this.setSelected(null)
      this.updateVertexHelpers()
      this.refreshVertexGizmo()
      return
    }
    const mesh = hit.object as THREE.Mesh
    const positions = this.positionsByMesh.get(mesh.name)
    const positionAttribute = mesh.geometry.getAttribute('position')
    if (!positions || !positionAttribute) return
    const localHit = mesh.worldToLocal(hit.point.clone())
    const index = nearestTriangleVertex(positions, mesh.geometry.index?.array ?? null, hit.faceIndex, [localHit.x, localHit.y, localHit.z])
    if (index === null) return
    if (!additive) this.selectedVertices.clear()
    const selected = this.selectedVertices.get(mesh.name) ?? new Set<number>()
    if (additive && selected.has(index)) selected.delete(index)
    else selected.add(index)
    if (selected.size) this.selectedVertices.set(mesh.name, selected)
    else this.selectedVertices.delete(mesh.name)
    this.selectedMesh = mesh.name
    this.setSelected(mesh.name)
    this.updateVertexHelpers()
    this.refreshVertexGizmo()
  }

  private selectVerticesInBox(start: { x: number; y: number }, end: { x: number; y: number }, additive: boolean) {
    if (!this.model) return
    const bounds = this.renderer.domElement.getBoundingClientRect()
    const toNdc = (point: { x: number; y: number }) => ({
      x: ((point.x - bounds.left) / bounds.width) * 2 - 1,
      y: -((point.y - bounds.top) / bounds.height) * 2 + 1,
    })
    const a = toNdc(start)
    const b = toNdc(end)
    const rect = { left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) }
    if (!additive) {
      this.selectedVertices.clear()
      this.selectedMesh = null
    }
    this.model.updateMatrixWorld(true)
    this.camera.updateMatrixWorld(true)
    for (const [name, positions] of this.positionsByMesh) {
      const mesh = this.meshes.get(name)
      if (!mesh?.visible) continue
      const projected: Array<readonly [number, number] | null> = []
      for (let offset = 0; offset < positions.length; offset += 3) {
        const point = new THREE.Vector3(positions[offset]!, positions[offset + 1]!, positions[offset + 2]!)
          .applyMatrix4(mesh.matrixWorld)
          .project(this.camera)
        projected.push(point.z >= -1 && point.z <= 1 ? [point.x, point.y] : null)
      }
      const indices = indicesInRect(projected, rect)
      if (indices.length) {
        const selected = this.selectedVertices.get(name) ?? new Set<number>()
        for (const index of indices) selected.add(index)
        this.selectedVertices.set(name, selected)
        this.selectedMesh = name
      }
    }
    this.setSelected(this.selectedMesh)
    this.updateVertexHelpers()
    this.refreshVertexGizmo()
  }

  private beginVertexTransform() {
    if (!this.vertexEditMode || !this.selectedVertexCount()) return
    this.model?.updateMatrixWorld(true)
    this.vertexProxy.updateMatrixWorld(true)
    this.transformStart = this.vertexProxy.matrixWorld.clone()
    this.transformSnapshot = []
    for (const [name, indices] of this.selectedVertices) {
      const mesh = this.meshes.get(name)
      const positions = this.positionsByMesh.get(name)
      if (!mesh || !positions) continue
      for (const index of indices) {
        const offset = index * 3
        const before: VertexPosition = [positions[offset]!, positions[offset + 1]!, positions[offset + 2]!]
        const world = mesh.localToWorld(new THREE.Vector3(...before))
        this.transformSnapshot.push({ mesh, index, before, world })
      }
    }
  }

  private previewVertexTransform = () => {
    if (!this.transformSnapshot || !this.transformStart) return
    this.vertexProxy.updateMatrixWorld(true)
    const delta = this.vertexProxy.matrixWorld.clone().multiply(this.transformStart.clone().invert())
    for (const entry of this.transformSnapshot) {
      const positions = this.positionsByMesh.get(entry.mesh.name)
      if (!positions) continue
      const transformed = entry.world.clone().applyMatrix4(delta)
      const local = entry.mesh.worldToLocal(transformed)
      positions.set([local.x, local.y, local.z], entry.index * 3)
      const attribute = entry.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
      attribute.needsUpdate = true
    }
    this.updateVertexHelpers()
  }

  private finishVertexTransform() {
    if (!this.transformSnapshot) return
    this.previewVertexTransform()
    const changes: VertexChange[] = []
    for (const entry of this.transformSnapshot) {
      const positions = this.positionsByMesh.get(entry.mesh.name)
      if (!positions) continue
      const offset = entry.index * 3
      const after: VertexPosition = [positions[offset]!, positions[offset + 1]!, positions[offset + 2]!]
      if (entry.before.some((value, i) => Math.abs(value - after[i]!) > 1e-7)) {
        changes.push({ mesh: entry.mesh.name, index: entry.index, before: entry.before, after })
      }
    }
    this.transformSnapshot = null
    this.transformStart = null
    this.vertexHistory.record(changes)
    this.refreshEditedMeshes(changes)
    this.refreshVertexGizmo()
  }

  private refreshEditedMeshes(changes: readonly VertexChange[]) {
    const names = new Set(changes.map((change) => change.mesh))
    for (const name of names) {
      const mesh = this.meshes.get(name)
      if (!mesh) continue
      const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
      position.needsUpdate = true
      mesh.geometry.computeVertexNormals()
      mesh.geometry.computeBoundingBox()
      mesh.geometry.computeBoundingSphere()
    }
    this.updateVertexHelpers()
    this.selection?.update()
    this.emitVertexEditState()
  }

  /** Objeto 3D (glb) que substitui a imagem do efeito; null volta para a imagem. */
  async setEffectModel(effectId: string, glb: ArrayBuffer | null, name = '') {
    this.effectObjects.delete(effectId)
    if (glb) {
      const ext = name.toLowerCase().split('.').pop() ?? 'glb'
      const obj = ext === 'fbx' ? new FBXLoader().parse(glb, '') : ext === 'obj' ? new OBJLoader().parse(new TextDecoder().decode(glb)) : (await new GLTFLoader().parseAsync(glb, '')).scene
      // Normaliza para 1 unidade, centrado: o tamanho do efeito decide a escala.
      const box = new THREE.Box3().setFromObject(obj)
      const len = box.getSize(new THREE.Vector3()).length() || 1
      obj.position.sub(box.getCenter(new THREE.Vector3()))
      const holder = new THREE.Group()
      obj.scale.multiplyScalar(1 / len)
      obj.position.multiplyScalar(1 / len)
      holder.add(obj)
      this.effectObjects.set(effectId, holder)
    }
    const s = this.fx.get(effectId)
    if (s) { this.disposeFx(s); s.key = '' }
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

  /** Pivô (espaço do modelo, Y para cima) de cada peça com movimento: o export gira a peça no jogo em volta dele. */
  partPivots(): Record<string, PartInfo> {
    const out: Record<string, PartInfo> = {}
    // Pose de repouso: a peça pode estar no meio do giro da prévia; caixa e pivô saem sem animação.
    const saved = [...this.pivots.values()].map((pv) => ({ pv, pos: pv.group.position.clone(), quat: pv.group.quaternion.clone() }))
    for (const { pv } of saved) { pv.group.position.copy(pv.basePos); pv.group.quaternion.copy(pv.baseQuat) }
    try {
      for (const part of this.project?.parts ?? []) {
        if (!part.motions.length) continue
        const box = this.partBox(part.mesh)
        const verts = this.meshes.get(part.mesh)?.geometry.getAttribute('position')?.count ?? 0
        out[part.mesh] = {
          pivot: this.pivotPoint(part).toArray() as [number, number, number],
          center: (box?.getCenter(new THREE.Vector3()) ?? new THREE.Vector3()).toArray() as [number, number, number],
          size: (box?.getSize(new THREE.Vector3()) ?? new THREE.Vector3()).toArray() as [number, number, number],
          verts,
        }
      }
    } finally {
      for (const { pv, pos, quat } of saved) { pv.group.position.copy(pos); pv.group.quaternion.copy(quat) }
      this.model?.updateMatrixWorld(true)
    }
    return out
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
    this.disposeRenderMaterials()
    let i = 0
    const configured = new Set(this.project?.parts.map((p) => p.mesh) ?? [])
    for (const [name, mesh] of this.meshes) {
      i++
      const original = this.originals.get(mesh)!
      mesh.visible = !this.view.partsOnly || configured.has(name)
      if (this.renderMode === 'solid') {
        const material = new THREE.MeshStandardMaterial({ color: 0x9b9b9b, roughness: 0.72, metalness: 0.08 })
        this.renderMaterials.add(material)
        mesh.material = material
        continue
      }
      if (this.renderMode === 'wireframe') {
        const material = new THREE.MeshBasicMaterial({ color: 0xecd3b5, wireframe: true })
        this.renderMaterials.add(material)
        mesh.material = material
        continue
      }
      if (this.view.partColours) {
        const hue = (i * 0.137) % 1
        const material = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue, 0.55, 0.5), roughness: 0.6 })
        this.renderMaterials.add(material)
        mesh.material = material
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
        this.renderMaterials.add(c)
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
    for (const [id, a] of this.attachObjs) if (!ids.has(id)) { if (id === this.gizmoTarget) this.setAttachmentGizmo(null); a.obj.removeFromParent(); this.attachObjs.delete(id) }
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
      if (a.id === this.gizmoTarget) this.objectGizmo.attach(obj)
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
    let down: { x: number; y: number; shift: boolean; ctrl: boolean } | null = null
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.vertexGizmo.axis || this.objectGizmo.axis) return
      // Alt + esquerdo ainda permite orbit no Edit Mode.
      if (this.vertexEditMode && !e.altKey) {
        this.controls.enabled = false
        e.stopImmediatePropagation()
      }
      down = { x: e.clientX, y: e.clientY, shift: e.shiftKey, ctrl: e.ctrlKey }
    }, { capture: true })
    el.addEventListener('pointermove', (e) => {
      if (!down || !this.vertexEditMode || Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 4) return
      const bounds = this.host.getBoundingClientRect()
      const left = Math.min(e.clientX, down.x) - bounds.left
      const top = Math.min(e.clientY, down.y) - bounds.top
      this.selectionBox.style.left = `${left}px`
      this.selectionBox.style.top = `${top}px`
      this.selectionBox.style.width = `${Math.abs(e.clientX - down.x)}px`
      this.selectionBox.style.height = `${Math.abs(e.clientY - down.y)}px`
      this.selectionBox.classList.remove('hidden')
    })
    el.addEventListener('pointerup', (e) => {
      if (!down) return
      const start = down
      down = null
      this.selectionBox.classList.add('hidden')
      if (this.vertexEditMode && !this.vertexGizmo.dragging) this.controls.enabled = true
      if (this.vertexGizmo.dragging || this.objectGizmo.dragging) return
      const additive = start.shift || start.ctrl || e.shiftKey || e.ctrlKey
      if (this.vertexEditMode && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) {
        this.selectVerticesInBox(start, { x: e.clientX, y: e.clientY }, additive)
        return
      }
      const r = el.getBoundingClientRect()
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      if (this.vertexEditMode) {
        this.selectVertexAt(ndc, additive)
        return
      }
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
    this.applyTimeline()
    this.root.updateMatrixWorld(true)
    this.updateEffects(dt, t)
    this.updateVertexHelperMatrices()
    for (const helper of this.bones) helper.updateMatrixWorld(true)
    this.selection?.update()
    this.controls.update()
    for (const l of this.socketLinks) {
      l.node.updateWorldMatrix(true, false)
      l.node.getWorldPosition(l.marker.position)
      l.node.getWorldQuaternion(l.marker.quaternion)
    }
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

  /** Prende o gizmo (G mover, R girar, S escalar) no anexo; null solta. */
  setAttachmentGizmo(id: string | null, mode: TransformControlsMode = 'translate') {
    this.gizmoTarget = id
    const obj = id ? this.attachObjs.get(id)?.obj : undefined
    if (!obj) {
      this.objectGizmo.detach()
      this.objectGizmo.enabled = false
      return
    }
    this.objectGizmo.attach(obj)
    this.objectGizmo.setMode(mode)
    this.objectGizmo.setSpace('local')
    this.objectGizmo.enabled = true
  }

  setAttachmentVisible(id: string, visible: boolean) {
    const obj = this.attachObjs.get(id)?.obj
    if (obj) obj.visible = visible
  }

  private emitAttachmentPose() {
    const id = this.gizmoTarget
    const a = id ? this.project?.attachments?.find((x) => x.id === id) : undefined
    const obj = id ? this.attachObjs.get(id)?.obj : undefined
    if (!id || !a || !obj) return
    const r = obj.rotation
    const rad = THREE.MathUtils.radToDeg
    this.onAttachmentPose(id, {
      pos: [obj.position.x - a.at[0], obj.position.y - a.at[1], obj.position.z - a.at[2]],
      rot: [rad(r.x), rad(r.y), rad(r.z)],
      scale: [obj.scale.x, obj.scale.y, obj.scale.z],
    })
  }

  /** Quadro da timeline a mostrar; null desliga as chaves (só os movimentos em loop). */
  setTimelineFrame(frame: number | null) {
    this.timelineFrame = frame
  }

  private applyTimeline() {
    const tl = this.project?.timeline
    for (const pv of this.pivots.values()) pv.group.scale.set(1, 1, 1)
    // Anexos tocados pela timeline voltam ao lugar original antes de aplicar o quadro.
    for (const id of this.timelineTouched) {
      const a = this.project?.attachments?.find((x) => x.id === id)
      const o = this.attachObjs.get(id)?.obj
      if (a && o && !(this.objectGizmo.dragging && id === this.gizmoTarget)) { o.position.set(...a.at); o.quaternion.identity(); o.scale.set(1, 1, 1) }
    }
    this.timelineTouched.clear()
    if (!tl || this.timelineFrame === null) return
    for (const track of tl.tracks) {
      const pose = sampleTrack(track.keys, this.timelineFrame)
      if (!pose) continue
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(deg(pose.rot[0]), deg(pose.rot[1]), deg(pose.rot[2])))
      if (track.target.startsWith('part:')) {
        const g = this.pivots.get(track.target.slice(5))?.group
        if (!g) continue
        g.position.add(new THREE.Vector3(...pose.pos))
        g.quaternion.multiply(q)
        g.scale.set(...pose.scale)
      } else if (track.target.startsWith('attach:')) {
        const id = track.target.slice(7)
        const o = this.attachObjs.get(id)?.obj
        if (!o || (this.objectGizmo.dragging && id === this.gizmoTarget)) continue
        o.position.add(new THREE.Vector3(...pose.pos))
        o.quaternion.copy(q)
        o.scale.set(...pose.scale)
        this.timelineTouched.add(id)
      }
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
      s = { key: '', sprites: [], models: [], particles: [], tracers: [] }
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
    for (const m of s.models) m.removeFromParent()
    s.models = []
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
    const color = e.colors[Math.floor(Math.random() * e.colors.length)] ?? '#FFFFFF'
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
    const key = [e.movement, e.count, e.picture, e.color, e.size, e.model ?? ''].join('|')
    const proto = e.model ? this.effectObjects.get(e.id) : undefined
    // Objeto 3D ou PNG do usuário ainda não chegou neste viewport: não desenha nada no lugar
    // (antes caía na imagem padrão e aparecia uma figura que o usuário nunca escolheu).
    if ((e.model && !proto) || (e.customImage && !this.customImages.get(e.id))) {
      if (s.sprites.length || s.models.length) this.disposeFx(s)
      s.key = ''
      return
    }
    if (e.movement === 'circle' && proto) {
      if (s.key !== key || s.models.length !== e.count) {
        this.disposeFx(s)
        s.models = Array.from({ length: e.count }, () => { const o = proto.clone(true); this.scene.add(o); return o })
        s.key = key
      }
      const c = this.anchorWorld(e.anchor)
      const b = this.barrelLocal().transformDirection(this.root.matrixWorld)
      const u = new THREE.Vector3(0, 1, 0)
      if (Math.abs(u.dot(b)) > 0.9) u.set(0, 0, 1)
      const v = new THREE.Vector3().crossVectors(b, u).normalize()
      u.crossVectors(v, b).normalize()
      const pose = this.timelineFrame !== null ? this.project?.timeline?.tracks.find((x) => x.target === `effect:${e.id}`) : undefined
      const p = pose ? sampleTrack(pose.keys, this.timelineFrame ?? 0) : null
      if (p) c.add(new THREE.Vector3(...p.pos))
      const extraScale = p ? p.scale[0] : 1
      const axis = AXIS[e.modelAxis ?? 'y']
      s.models.forEach((m, i) => {
        const ang = deg(e.circleSpeed) * t + (i / Math.max(1, e.count)) * Math.PI * 2
        const r = e.count === 1 && e.distance === 0 ? 0 : e.distance + Math.sin(t * 2.3 + i) * e.wobble * e.distance * 0.3
        m.position.copy(c).addScaledVector(u, Math.cos(ang) * r).addScaledVector(v, Math.sin(ang) * r)
        m.quaternion.setFromAxisAngle(axis, deg(e.modelSpin ?? 90) * t + i)
        if (p) m.quaternion.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(deg(p.rot[0]), deg(p.rot[1]), deg(p.rot[2]))))
        m.scale.setScalar(e.size * 2 * extraScale)
      })
      return
    }
    if (s.models.length) { for (const m of s.models) m.removeFromParent(); s.models = [] }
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
    const c0 = new THREE.Color(e.colors[0] ?? '#FFFFFF')
    const c1 = new THREE.Color(e.colors[1] ?? e.colors[0] ?? '#FFFFFF')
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

const SOCKET_LABEL: Array<[RegExp, string]> = [[/muzzle/i, 'muzzle'], [/scop/i, 'scope'], [/grip/i, 'grip'], [/clip/i, 'clip'], [/supp/i, 'suppressor'], [/flsh/i, 'flashlight'], [/root/i, 'root']]
function socketLabel(name: string, size: number): THREE.Sprite {
  const text = `${SOCKET_LABEL.find(([re]) => re.test(name))?.[1] ?? name} · ${name}`
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 64
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(0,0,0,0.75)'
  g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = '#FFFFFF'
  g.font = '28px Consolas, monospace'
  g.textBaseline = 'middle'
  g.fillText(text, 14, 32)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }))
  sprite.scale.set(size * 0.16, size * 0.02, 1)
  return sprite
}
