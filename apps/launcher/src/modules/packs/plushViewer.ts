// Prévia da pelúcia: manequim do VELLUM + a pelúcia presa ao ponto do osso escolhido, com o deslocamento e a
// rotação do config. É uma APROXIMAÇÃO: o manequim está em pose A e sem esqueleto do GTA, e a animação do jogo
// muda a pose do braço. O encaixe final se calibra no jogo com /<comando>_ajuste.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import type { Attach } from './plushScript'

type Anchor = 'right' | 'left' | 'chest' | 'chest_high'
const BONE_ANCHOR: Record<number, Anchor> = { 57005: 'right', 28422: 'right', 18905: 'left', 60309: 'left', 24817: 'chest', 24818: 'chest_high' }

/** Eixos do GTA (X direita, Y frente, Z cima) → three (o manequim olha para +Z, com Y para cima). */
const gta = (x: number, y: number, z: number) => new THREE.Vector3(-x, z, y)

export class PlushViewer {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100)
  private controls: OrbitControls
  private body = new THREE.Group()
  private holder = new THREE.Group()
  private plush = new THREE.Group()
  private anchors: Record<Anchor, THREE.Vector3> = { right: new THREE.Vector3(-0.55, -0.15, 0), left: new THREE.Vector3(0.55, -0.15, 0), chest: new THREE.Vector3(0, 0.45, 0.05), chest_high: new THREE.Vector3(0, 0.55, 0.05) }
  private raf = 0
  private dirty = true
  private resize: ResizeObserver
  private textures: THREE.Texture[] = []

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.className = 'block h-full w-full'
    host.appendChild(this.renderer.domElement)
    this.scene.background = new THREE.Color(0x171717)
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x303030, 1.4))
    const key = new THREE.DirectionalLight(0xffffff, 1.3)
    key.position.set(1.5, 2, 3)
    this.scene.add(key)
    this.scene.add(this.body, this.holder)
    this.holder.add(this.plush)
    const grid = new THREE.GridHelper(2, 20, 0x404040, 0x262626)
    grid.position.y = -1
    this.scene.add(grid)
    this.camera.position.set(0.4, 0.4, 2.6)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(0, 0.1, 0)
    this.controls.addEventListener('change', () => { this.dirty = true })
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.fit()
    const loop = () => { this.raf = requestAnimationFrame(loop); if (!this.dirty) return; this.dirty = false; this.renderer.render(this.scene, this.camera) }
    loop()
  }

  private fit() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.dirty = true
  }

  /** Manequim (OBJ do VELLUM). Mãos = pontas dos braços em X; peito pela altura do corpo. */
  loadBody(objText: string) {
    this.body.clear()
    const obj = new OBJLoader().parse(objText)
    const mat = new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.85, transparent: true, opacity: 0.55 })
    const box = new THREE.Box3().setFromObject(obj)
    const right: THREE.Vector3[] = [], left: THREE.Vector3[] = []
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      o.material = mat
      const p = o.geometry.getAttribute('position')
      for (let i = 0; i < p.count; i += 3) {
        const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i))
        if (v.x < box.min.x * 0.92) right.push(v)
        if (v.x > box.max.x * 0.92) left.push(v)
      }
    })
    const mean = (vs: THREE.Vector3[], d: THREE.Vector3) => (vs.length ? vs.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(vs.length) : d)
    const h = box.max.y - box.min.y
    this.anchors = {
      right: mean(right, this.anchors.right),
      left: mean(left, this.anchors.left),
      chest: new THREE.Vector3(0, box.min.y + h * 0.78, 0.08),
      chest_high: new THREE.Vector3(0, box.min.y + h * 0.83, 0.08),
    }
    this.body.add(obj)
    this.dirty = true
  }

  /** Pelúcia a partir do .obj (Y para cima, como o Blender exporta). Malhas desmarcadas ficam fora. */
  loadObj(objText: string, skip: readonly string[], scale: number, images: Map<string, Uint8Array>, mapOf: (material: string) => string | null) {
    this.clearPlush()
    const obj = new OBJLoader().parse(objText)
    const cache = new Map<string, THREE.Material>()
    const matFor = (name: string) => {
      let m = cache.get(name)
      if (m) return m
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
      m = mat
      return m
    }
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const names = Array.isArray(o.material) ? o.material.map((x) => x.name) : [o.material.name]
      o.material = Array.isArray(o.material) ? names.map(matFor) : matFor(names[0]!)
      o.visible = !skip.includes(o.name)
    })
    // .obj (Y cima) → GTA (x, -z, y) → three (-X, Z, Y) = (-x, y, -z): meia-volta em Y.
    obj.rotation.y = Math.PI
    obj.scale.setScalar(scale)
    this.plush.add(obj)
    this.dirty = true
  }

  setAttach(a: Attach) {
    const anchor = this.anchors[BONE_ANCHOR[a.bone] ?? 'right']
    this.holder.position.copy(anchor).add(gta(a.pos[0], a.pos[1], a.pos[2]))
    // Rotação do AttachEntityToEntity (graus, ordem do jogo aproximada como ZYX nos eixos do GTA).
    const r = a.rot.map((d) => THREE.MathUtils.degToRad(d)) as [number, number, number]
    this.holder.rotation.set(0, 0, 0)
    const q = new THREE.Quaternion()
      .setFromAxisAngle(gta(0, 0, 1).normalize(), r[2])
      .multiply(new THREE.Quaternion().setFromAxisAngle(gta(0, 1, 0).normalize(), r[1]))
      .multiply(new THREE.Quaternion().setFromAxisAngle(gta(1, 0, 0).normalize(), r[0]))
    this.holder.quaternion.copy(q)
    this.dirty = true
  }

  /** Tamanho da pelúcia (m), para conferir a escala contra o manequim. */
  size(): THREE.Vector3 {
    const b = new THREE.Box3().setFromObject(this.plush)
    return b.isEmpty() ? new THREE.Vector3() : b.getSize(new THREE.Vector3())
  }

  private clearPlush() {
    this.plush.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
    this.plush.clear()
    for (const t of this.textures) t.dispose()
    this.textures = []
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resize.disconnect()
    this.clearPlush()
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
