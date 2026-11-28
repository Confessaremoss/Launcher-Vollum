// Viewport compacto para prévia de roupas e peças (Explorer e Cloth Studio).
// Esquerdo gira, scroll zoom, meio pan; Shift+meio move na vertical; Espaço liga o giro automático.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { DDSLoader } from 'three/examples/jsm/loaders/DDSLoader.js'
import { stripShorts } from '../../modules/clothing/bodyMath'

/**
 * Geometria segura para roupas do GTA: tira a cor de vértice (o RAGE guarda vento/AO nela e vem 0,0,0,
 * o que deixa a peça inteira preta), recalcula normais que faltam e garante o canal uv primário.
 */
function cleanGeometry(geo: THREE.BufferGeometry) {
  if (geo.getAttribute('color')) geo.deleteAttribute('color')
  if (!geo.getAttribute('normal')) geo.computeVertexNormals()
  if (!geo.getAttribute('uv') && geo.getAttribute('uv1')) geo.setAttribute('uv', geo.getAttribute('uv1'))
}

/** O glb vindo do .ydd/.ydr não traz material: troca por um PBR claro (sem metal, sem cor de vértice escura). */
function studioMaterials(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    cleanGeometry(mesh.geometry)
    // Opaco: muitas texturas do GTA guardam outra coisa no alfa e deixariam a peça invisível.
    // Sem textura: cinza neutro claro (#B8B8B8), nunca preto, para o relevo aparecer.
    mesh.material = new THREE.MeshStandardMaterial({ color: 0xb8b8b8, vertexColors: false, metalness: 0, roughness: 0.85, side: THREE.DoubleSide })
  })
}

/**
 * Arquivo importado (obj/fbx/glb) mantém a textura, mas sem os ajustes que deixam a malha preta sem
 * mapa de ambiente: metal alto, cor de vértice zerada, cor base escura com textura por cima.
 */
function safeMaterials(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    cleanGeometry(mesh.geometry)
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const fixed = list.map((m) => {
      const src = m as THREE.MeshStandardMaterial & { map?: THREE.Texture | null }
      const map = src?.map ?? null
      if (map) { map.colorSpace = THREE.SRGBColorSpace; map.needsUpdate = true }
      const out = new THREE.MeshStandardMaterial({ color: 0xffffff, map, vertexColors: false, metalness: 0, roughness: 0.85, side: THREE.DoubleSide })
      if (!map && src && 'color' in src && src.color) out.color.copy(src.color)
      m?.dispose?.()
      return out
    })
    mesh.material = Array.isArray(mesh.material) ? fixed : fixed[0]!
  })
}

/** GTA é Z para cima; o three é Y. Se a malha está "deitada", põe de pé. */
export function isZUp(obj: THREE.Object3D): boolean {
  const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3())
  return size.z > size.y * 1.2
}


/** Manequim próprio (.obj/.glb do usuário) já processado para vestir. */
export type CustomBody = {
  data: ArrayBuffer
  kind: 'obj' | 'glb'
  arms: 'full' | 'short' | 'hands'
  /** Partes escondidas porque a roupa cobre (lowr, feet, head...). */
  hide: Set<string>
  /** Direção dos dedos das roupas do GTA (sinal em Z); null = não conferir. */
  toeZ: number | null
}

/** Parte do corpo de cada triângulo: nome do objeto (g/o) ou do material (usemtl). */
function partOf(label: string): string {
  const m = /(head|uppr|lowr|feet|hand|teef)/i.exec(label)
  return m ? m[1]!.toLowerCase() : ''
}

/**
 * Esconde triângulos sem mexer nos outros: com índice, tira do índice; sem índice (OBJ), achata
 * os 3 vértices num ponto (triângulo degenerado, não desenha).
 */
function hideTriangles(mesh: THREE.Mesh, hide: (tri: number, part: string, cx: number) => boolean, partFor: (tri: number) => string) {
  const geo = mesh.geometry
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const idx = geo.getIndex()
  const tris = (idx ? idx.count : pos.count) / 3
  const v = (t: number, k: number) => (idx ? idx.getX(t * 3 + k) : t * 3 + k)
  if (idx) {
    const keep: number[] = []
    for (let t = 0; t < tris; t++) {
      const cx = (Math.abs(pos.getX(v(t, 0))) + Math.abs(pos.getX(v(t, 1))) + Math.abs(pos.getX(v(t, 2)))) / 3
      if (!hide(t, partFor(t), cx)) keep.push(v(t, 0), v(t, 1), v(t, 2))
    }
    geo.setIndex(keep)
  } else {
    for (let t = 0; t < tris; t++) {
      const cx = (Math.abs(pos.getX(t * 3)) + Math.abs(pos.getX(t * 3 + 1)) + Math.abs(pos.getX(t * 3 + 2))) / 3
      if (!hide(t, partFor(t), cx)) continue
      for (const k of [1, 2]) pos.setXYZ(t * 3 + k, pos.getX(t * 3), pos.getY(t * 3), pos.getZ(t * 3))
    }
    pos.needsUpdate = true
  }
}

/** Monta o manequim próprio: tira o short, esconde braços pela manga e o que a roupa cobre. */
async function customBody(c: CustomBody): Promise<THREE.Object3D> {
  const root = c.kind === 'glb'
    ? (await new GLTFLoader().parseAsync(c.data, '')).scene
    : new OBJLoader().parse(new TextDecoder().decode(c.data))
  root.updateMatrixWorld(true)
  // Alcance dos braços: maior |x| das malhas de tronco (uppr); sem nome, o corpo todo.
  let armX = 0
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const box = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as THREE.BufferAttribute)
    armX = Math.max(armX, Math.abs(box.min.x), Math.abs(box.max.x))
  })
  // Braço em pose A: ombro ~36% do alcance, cotovelo ~60%, mãos a partir de ~83%.
  const [from, to] = c.arms === 'hands' ? [0.36, 0.83] : c.arms === 'short' ? [0.36, 0.6] : [2, 2]
  let pelvis: { waistY: number; hipX: number; z: number } | null = null
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const groups = mesh.geometry.groups
    const partFor = (t: number) => {
      if (groups.length && mats.length > 1) {
        const g = groups.find((x) => t * 3 >= x.start && t * 3 < x.start + x.count)
        return partOf(mats[g?.materialIndex ?? 0]?.name ?? mesh.name)
      }
      return partOf(mesh.name || mats[0]?.name || '')
    }
    // Short do masculino: ilha da cintura da malha de pernas (lowr). O quadril liso entra no lugar.
    if (partOf(mesh.name) === 'lowr') {
      const b = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as THREE.BufferAttribute)
      pelvis = { waistY: b.max.y, hipX: Math.min(Math.max(Math.abs(b.min.x), b.max.x) * 0.62, 0.17), z: (b.min.z + b.max.z) / 2 }
    }
    if (partOf(mesh.name) === 'lowr' && mesh.geometry.getIndex()) {
      const pos = mesh.geometry.getAttribute('position')!
      const keep = stripShorts(pos.array as ArrayLike<number>, mesh.geometry.getIndex()!.array as ArrayLike<number>)
      mesh.geometry.setIndex(keep)
    } else if (partOf(mesh.name) === 'lowr') {
      const n = mesh.geometry.getAttribute('position')!.count
      mesh.geometry.setIndex(stripShorts(mesh.geometry.getAttribute('position')!.array as ArrayLike<number>, Array.from({ length: n }, (_, i) => i)))
    }
    hideTriangles(mesh, (_t, part, cx) => {
      if (part && c.hide.has(part)) return true
      return (part === 'uppr' || part === '') && cx >= armX * from && cx <= armX * to
    }, partFor)
  })
  // Quadril liso (justo, sem volume de short) fechando a cintura onde o short saiu.
  if (pelvis && !c.hide.has('lowr')) {
    const p = pelvis as { waistY: number; hipX: number; z: number }
    const hip = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshStandardMaterial())
    hip.name = 'quadril-liso'
    hip.position.set(0, p.waistY - 0.1, p.z)
    hip.scale.set(p.hipX * 0.95, 0.12, 0.1)
    root.add(hip)
  }
  // Dedos para o mesmo lado das roupas do GTA (o export do 3ds Max/Blender pode virar 180°).
  if (c.toeZ !== null) {
    let feetZ = 0
    let feetN = 0
    const box = new THREE.Box3().setFromObject(root)
    root.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const pos = mesh.geometry.getAttribute('position')!
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) < box.min.y + 0.08) { feetZ += pos.getZ(i); feetN++ }
    })
    if (feetN && Math.sign(feetZ / feetN) !== Math.sign(c.toeZ) && Math.abs(c.toeZ) > 0.005) root.rotation.y = Math.PI
  }
  return root
}

/**
 * Tira o short da calça base (fica só o que desce até o chão: as pernas). O limite vale para o objeto
 * inteiro: no .ydd a pele e o short costumam ser malhas separadas, e o short sozinho não tem "chão".
 */
function removeShorts(root: THREE.Object3D) {
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  if (box.isEmpty()) return
  const limit = box.min.y + (box.max.y - box.min.y) * 0.35
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const pos = mesh.geometry.getAttribute('position')
    if (!pos) return
    const idx = mesh.geometry.getIndex()
    const index = idx ? (idx.array as ArrayLike<number>) : Array.from({ length: pos.count }, (_, i) => i)
    const keep = stripShorts(pos.array as ArrayLike<number>, index, limit)
    if (keep.length === 0) mesh.visible = false
    else if (keep.length !== index.length) mesh.geometry.setIndex(keep)
  })
}

/** Medidas das pernas lisas (ver legFrame em bodyMath). */
export type LegFrame = { waistY: number; ankleY: number; soleY: number; hipX: number; legZ: number; footZ: number; footLen: number }

/**
 * Pernas, quadril e pés lisos do manequim cru (sem calça e sem sapato), no espaço do corpo do GTA.
 * Justos: a calça ou o sapato de verdade vestem por cima sem atravessar.
 */
function bareLegs(f: LegFrame, legs: boolean, feet: boolean, pelvis = legs): THREE.Group {
  const g = new THREE.Group()
  g.name = 'pernas-lisas'
  const mat = new THREE.MeshStandardMaterial({ color: 0xd6c7b2, roughness: 0.85, metalness: 0, side: THREE.DoubleSide })
  const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.scale.set(sx, sy, sz)
    g.add(m)
  }
  const legX = f.hipX * 0.52
  const hipY = f.waistY - 0.1
  const kneeY = hipY - (hipY - f.ankleY) * 0.5
  if (pelvis) {
    // Quadril: elipsoide justo logo abaixo da cintura.
    add(new THREE.SphereGeometry(1, 32, 20), 0, hipY + 0.02, f.legZ, f.hipX * 0.95, 0.12, 0.1)
  }
  if (legs) {
    for (const side of [-1, 1]) {
      const thigh = new THREE.CylinderGeometry(0.075, 0.056, hipY - kneeY, 24, 1, true)
      add(thigh, side * legX, (hipY + kneeY) / 2, f.legZ)
      add(new THREE.SphereGeometry(0.057, 20, 14), side * legX, kneeY, f.legZ)
      const calf = new THREE.CylinderGeometry(0.056, 0.036, kneeY - f.ankleY, 24, 1, true)
      add(calf, side * legX, (kneeY + f.ankleY) / 2, f.legZ)
      add(new THREE.SphereGeometry(0.037, 16, 12), side * legX, f.ankleY, f.legZ)
    }
  }
  if (feet) {
    for (const side of [-1, 1]) {
      // Pé descalço: cápsula deitada na direção dos dedos (o centro do sapato base diz para onde é a frente).
      const foot = new THREE.CapsuleGeometry(0.04, Math.max(0.05, f.footLen - 0.08), 8, 16)
      foot.rotateX(Math.PI / 2)
      add(foot, side * legX, f.soleY + 0.035, f.footZ, 1, 0.85, 1)
    }
  }
  return g
}

/** Manequim simples (1,8 m, pés no chão) para quando o corpo do jogo não está no catálogo. */
function mannequin(): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: 0xd6c7b2, roughness: 0.85, metalness: 0 })
  const add = (geo: THREE.BufferGeometry, x: number, y: number, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m) }
  add(new THREE.SphereGeometry(0.11, 24, 16), 0, 1.66)
  add(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 16), 0, 1.53)
  add(new THREE.CapsuleGeometry(0.17, 0.42, 6, 16), 0, 1.22)
  add(new THREE.CapsuleGeometry(0.045, 0.56, 4, 12), -0.25, 1.15)
  add(new THREE.CapsuleGeometry(0.045, 0.56, 4, 12), 0.25, 1.15)
  add(new THREE.CapsuleGeometry(0.07, 0.72, 4, 12), -0.1, 0.5)
  add(new THREE.CapsuleGeometry(0.07, 0.72, 4, 12), 0.1, 0.5)
  add(new THREE.SphereGeometry(0.045, 16, 12), -0.25, 0.8)
  add(new THREE.SphereGeometry(0.045, 16, 12), 0.25, 0.8)
  add(new THREE.BoxGeometry(0.09, 0.06, 0.22), -0.1, 0.03, 0.04)
  add(new THREE.BoxGeometry(0.09, 0.06, 0.22), 0.1, 0.03, 0.04)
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
    const obj = (await new GLTFLoader().parseAsync(buffer, '')).scene
    studioMaterials(obj)
    if (!yUp) obj.rotation.x = -Math.PI / 2
    return this.loadObject(obj, false)
  }

  /** Mostra um objeto já carregado, centralizado. keepMaterials: mantém o material do arquivo (obj/fbx/glb texturizado). */
  loadObject(obj: THREE.Object3D, keepMaterials = true): THREE.Object3D {
    this.clear()
    if (!keepMaterials) studioMaterials(obj)
    else safeMaterials(obj)
    obj.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(obj)
    const centre = box.getCenter(new THREE.Vector3())
    obj.position.sub(centre)
    const pivot = new THREE.Group()
    pivot.add(obj)
    this.scene.add(pivot)
    this.model = pivot
    this.home = box.getSize(new THREE.Vector3()).length() || 1
    this.resetCamera()
    return obj
  }

  private home = 1

  /** Volta a câmera para a vista inicial do objeto. */
  resetCamera() {
    const size = this.home
    if (this.model) this.model.rotation.y = 0
    this.controls.target.set(0, 0, 0)
    this.camera.position.set(0, size * 0.1, size * 1.4)
    this.camera.near = size / 200
    this.camera.far = size * 50
    this.camera.updateProjectionMatrix()
    this.controls.update()
    this.dirty = true
  }

  /**
   * Personagem + peças vestidas. Corpo do jogo e peças passam pela MESMA conversão de eixo (cada glb diz
   * se já vem Y-up) e ficam na mesma origem 0,0,0 e escala 1:1: no GTA as peças freemode já estão no
   * espaço do esqueleto, então caem no lugar sozinhas. Só o manequim provisório (sem corpo do jogo)
   * usa o encaixe aproximado por slot. Devolve as raízes: corpo... e depois as peças, na ordem pedida.
   */
  async loadOnBody(
    body: Array<{ glb: ArrayBuffer; yUp: boolean; strip?: boolean }>,
    pieces: Array<{ glb: ArrayBuffer; yUp: boolean; anchor: { y: number; h: number } }>,
    bare?: { frame: LegFrame; legs: boolean; feet: boolean; pelvis?: boolean } | null,
    custom?: CustomBody | null,
  ): Promise<THREE.Object3D[]> {
    this.clear()
    const pivot = new THREE.Group()
    const roots: THREE.Object3D[] = []
    const parse = async (b: ArrayBuffer, yUp: boolean) => {
      const o = (await new GLTFLoader().parseAsync(b, '')).scene
      studioMaterials(o)
      if (!yUp) o.rotation.x = -Math.PI / 2
      return o
    }
    const bodyGroup = new THREE.Group()
    bodyGroup.name = 'corpo'
    for (const b of body) {
      const o = await parse(b.glb, b.yUp)
      if (b.strip) removeShorts(o)
      bodyGroup.add(o)
      roots.push(o)
    }
    const pelvis = bare?.pelvis ?? bare?.legs ?? false
    if (body.length && bare && (bare.legs || bare.feet || pelvis)) bodyGroup.add(bareLegs(bare.frame, bare.legs, bare.feet, pelvis))
    if (custom) {
      const o = await customBody(custom)
      studioMaterials(o)
      bodyGroup.add(o)
      roots.push(o)
    }
    const usingMannequin = body.length === 0 && !custom
    if (usingMannequin) bodyGroup.add(mannequin())
    pivot.add(bodyGroup)
    const objs: THREE.Object3D[] = []
    for (const p of pieces) { const o = await parse(p.glb, p.yUp); objs.push(o); pivot.add(o) }
    pivot.updateMatrixWorld(true)
    if (usingMannequin) {
      // Manequim não tem o esqueleto do GTA: encaixe aproximado pela altura do slot.
      const bodyBox = new THREE.Box3().setFromObject(bodyGroup)
      const bodyH = bodyBox.getSize(new THREE.Vector3()).y || 1.8
      objs.forEach((o, i) => {
        const anchor = pieces[i]!.anchor
        const box = new THREE.Box3().setFromObject(o)
        if (box.isEmpty()) return
        const size = box.getSize(new THREE.Vector3())
        o.scale.multiplyScalar(Math.min(Math.max((anchor.h * bodyH) / Math.max(size.y, 1e-4), 0.01), 100))
        pivot.updateMatrixWorld(true)
        const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())
        o.position.add(new THREE.Vector3(-c.x, bodyBox.min.y + anchor.y * bodyH - c.y, -c.z))
      })
    }
    roots.push(...objs)
    pivot.updateMatrixWorld(true)
    // Centraliza o conjunto inteiro (corpo + peças juntos: ninguém sai do lugar relativo).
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
    this.applyBodyColor()
    this.dirty = true
    return roots
  }

  private bodyColor = 0xd6c7b2
  /** Pele do jogo (textura) ou manequim liso na cor escolhida. */
  bodyTextured = false

  private applyBodyColor() {
    this.body?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      if (!m || !(o as THREE.Mesh).isMesh) return
      m.color.setHex(this.bodyTextured ? 0xffffff : this.bodyColor)
      if (!this.bodyTextured && m.map) { m.map.dispose(); m.map = null }
      m.needsUpdate = true
    })
    this.dirty = true
  }

  /** Cor do manequim (todas as partes do corpo) e do fundo; null = fundo transparente. */
  setColors(mannequinHex: number, background: number | null) {
    this.bodyColor = mannequinHex
    this.applyBodyColor()
    this.scene.background = background === null ? null : new THREE.Color(background)
    this.dirty = true
  }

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

  /** Textura comprimida (DDS DXT1/3/5) direto na GPU, quando o PNG não pôde ser gerado. */
  setTextureDds(dds: Uint8Array, target?: THREE.Object3D) {
    const root = target ?? this.model
    if (!root) return
    try {
      const data = new DDSLoader().parse(dds.buffer.slice(dds.byteOffset, dds.byteOffset + dds.byteLength) as ArrayBuffer, true)
      // Formato que o DDSLoader não reconhece (BC7 etc.): sem textura em vez de malha preta.
      if (!data.format || !data.mipmaps?.length) return
      const tex = new THREE.CompressedTexture(data.mipmaps as unknown as ImageData[], data.width, data.height, data.format as THREE.CompressedPixelFormat)
      tex.minFilter = data.mipmapCount === 1 ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter
      tex.colorSpace = THREE.SRGBColorSpace
      tex.needsUpdate = true
      root.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
        if (m && 'map' in m) { m.map?.dispose(); m.map = tex; m.color?.set(0xffffff); m.vertexColors = false; m.metalness = 0; m.roughness = 0.85; m.side = THREE.DoubleSide; m.needsUpdate = true }
      })
      this.dirty = true
    } catch { /* formato que a GPU não aceita: fica sem textura */ }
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
      tex.needsUpdate = true
      root.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
        if (m && 'map' in m) { m.map?.dispose(); m.map = tex; m.color?.set(0xffffff); m.vertexColors = false; m.metalness = 0; m.roughness = 0.85; m.side = THREE.DoubleSide; m.needsUpdate = true }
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
