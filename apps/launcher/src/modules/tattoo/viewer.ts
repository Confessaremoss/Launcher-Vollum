// Viewport do Criador de Tatuagens: manequim intacto (OBJ), clique no corpo posiciona a tatuagem
// como decal 3D e mede a posição/escala no UV da peça do corpo (o que o GTA usa no overlay).
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js'

export type Hit = { mesh: string; point: [number, number, number]; normal: [number, number, number] }
export type Placement = { hit: Hit; x: number; y: number; size: number; angle: number; opacity: number; flipH: boolean; flipV: boolean }
export type UvPlacement = { uv: { x: number; y: number }; scale: { x: number; y: number } } | null
export type View = 'front' | 'back' | 'left' | 'right'

export class TattooViewer {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100)
  private controls: OrbitControls
  private body = new THREE.Group()
  private meshes: THREE.Mesh[] = []
  private decals = new Map<string, { mesh: THREE.Mesh; tex: THREE.Texture }>()
  private raf = 0
  private dirty = true
  private resize: ResizeObserver
  private down: { x: number; y: number } | null = null
  private front = 1 // +1: o corpo olha para +Z
  onPick: ((hit: Hit) => void) | null = null

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.className = 'block h-full w-full'
    host.appendChild(this.renderer.domElement)
    this.scene.background = new THREE.Color(0x171717)
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x303030, 1.4))
    const key = new THREE.DirectionalLight(0xffffff, 1.4)
    key.position.set(1.5, 2, 3)
    this.scene.add(key)
    const back = new THREE.DirectionalLight(0xffffff, 0.8)
    back.position.set(-1.5, 1.5, -3)
    this.scene.add(back)
    this.scene.add(this.body)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.addEventListener('change', () => { this.dirty = true })
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.renderer.domElement.addEventListener('pointerdown', this.onDown)
    this.renderer.domElement.addEventListener('pointerup', this.onUp)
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

  private ray(clientX: number, clientY: number) {
    const r = this.renderer.domElement.getBoundingClientRect()
    const rc = new THREE.Raycaster()
    rc.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.camera)
    return rc.intersectObjects(this.meshes, false)[0]
  }
  private onDown = (e: PointerEvent) => { this.down = { x: e.clientX, y: e.clientY } }
  private onUp = (e: PointerEvent) => {
    if (!this.down || e.button !== 0 || Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 4) return
    const hit = this.ray(e.clientX, e.clientY)
    if (!hit?.face) return
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
    this.onPick?.({ mesh: hit.object.name || String(this.meshes.indexOf(hit.object as THREE.Mesh)), point: hit.point.toArray() as [number, number, number], normal: n.toArray() as [number, number, number] })
  }

  /** Manequim intacto: só material de pele (cor) e enquadramento. */
  loadBody(objText: string, skin: number) {
    this.clearDecals()
    this.body.clear()
    this.meshes = []
    const root = new OBJLoader().parse(objText)
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals()
      // Nome das partes do corpo (head/uppr/lowr/feet) antes de trocar o material: grupo do OBJ ou material.
      m.userData.parts = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => x?.name ?? '')
      m.material = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.8, metalness: 0, side: THREE.DoubleSide })
      this.meshes.push(m)
    })
    this.body.add(root)
    root.updateMatrixWorld(true)
    // Para onde o corpo olha: dedos dos pés (vértices mais baixos) do lado +Z ou -Z.
    const box = new THREE.Box3().setFromObject(root)
    let z = 0, n = 0
    for (const m of this.meshes) {
      const p = m.geometry.getAttribute('position')
      for (let i = 0; i < p.count; i += 3) if (p.getY(i) < box.min.y + 0.06) { z += p.getZ(i); n++ }
    }
    this.front = n && z / n < 0 ? -1 : 1
    this.view('front')
  }

  setSkin(color: number) {
    for (const m of this.meshes) (m.material as THREE.MeshStandardMaterial).color.set(color)
    this.dirty = true
  }

  view(v: View) {
    const d = 2.6
    const f = this.front
    const pos: Record<View, [number, number, number]> = { front: [0, 0.2, d * f], back: [0, 0.2, -d * f], left: [d * f, 0.2, 0], right: [-d * f, 0.2, 0] }
    this.camera.position.set(...pos[v])
    this.controls.target.set(0, -0.05, 0)
    this.controls.update()
    this.dirty = true
  }

  /** Zona do GTA pela posição no corpo (esquerda do personagem = lado +X quando ele olha para +Z). */
  /**
   * Mesmo ponto do outro lado do corpo (o manequim é simétrico em X): espelha ponto e normal e acha a
   * superfície real com um raio, para o UV sair certo no braço/perna do outro lado. null = não achou.
   */
  mirrorHit(hit: Hit): Hit | null {
    const p = new THREE.Vector3(-hit.point[0], hit.point[1], hit.point[2])
    const n = new THREE.Vector3(-hit.normal[0], hit.normal[1], hit.normal[2]).normalize()
    const rc = new THREE.Raycaster(p.clone().addScaledVector(n, 0.15), n.clone().negate(), 0, 0.4)
    const found = rc.intersectObjects(this.meshes, false)[0]
    if (!found) return null
    const fn = (found.face?.normal ?? n).clone().transformDirection(found.object.matrixWorld).normalize()
    return { mesh: found.object.name || String(this.meshes.indexOf(found.object as THREE.Mesh)), point: found.point.toArray() as [number, number, number], normal: fn.toArray() as [number, number, number] }
  }

  zoneOf(hit: Hit): string {
    const [x, y] = hit.point
    const left = x * this.front > 0
    if (y > 0.5) return 'ZONE_HEAD'
    if (Math.abs(x) > 0.2 && y > -0.25) return left ? 'ZONE_LEFT_ARM' : 'ZONE_RIGHT_ARM'
    if (y < -0.12) return left ? 'ZONE_LEFT_LEG' : 'ZONE_RIGHT_LEG'
    return 'ZONE_TORSO'
  }

  private frame(p: Placement) {
    const mesh = this.meshes.find((m) => (m.name || String(this.meshes.indexOf(m))) === p.hit.mesh) ?? this.meshes[0]!
    const n = new THREE.Vector3(...p.hit.normal).normalize()
    const helper = new THREE.Object3D()
    helper.position.set(...p.hit.point)
    helper.lookAt(helper.position.clone().add(n))
    helper.rotateZ(THREE.MathUtils.degToRad(p.angle))
    helper.updateMatrixWorld(true)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(helper.quaternion)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(helper.quaternion)
    // Desloca no plano da pele e "cai" de volta na superfície.
    const target = helper.position.clone().addScaledVector(right, p.x).addScaledVector(up, p.y)
    const rc = new THREE.Raycaster(target.clone().addScaledVector(n, 0.15), n.clone().negate(), 0, 0.4)
    const hit = rc.intersectObject(mesh, false)[0]
    return { mesh, helper, right, up, n, point: hit?.point ?? target, uv: hit?.uv ?? null, materialIndex: hit?.face?.materialIndex ?? 0, found: !!hit }
  }

  /** Parte do corpo do GTA onde a tatuagem cai (head, uppr, lowr, feet) pelo nome do grupo/material do OBJ. */
  partOf(p: Placement): string | null {
    const fr = this.frame(p)
    if (!fr.found) return null
    const names: string[] = [(fr.mesh.userData.parts as string[] | undefined)?.[fr.materialIndex] ?? '', fr.mesh.name]
    for (const n of names) {
      const m = /^(head|uppr|lowr|feet)_/i.exec(n)
      if (m) return m[1]!.toLowerCase()
    }
    return null
  }

  /** Costas: a normal da pele aponta para trás do corpo. */
  isBack(p: Placement): boolean {
    return this.frame(p).n.z * this.front < -0.3
  }

  /** Decal da tatuagem (atualiza se já existe). */
  async place(id: string, image: ImageBitmap, p: Placement) {
    const old = this.decals.get(id)
    const tex = old?.tex ?? new THREE.Texture(image as unknown as HTMLImageElement)
    if (!old) { tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.needsUpdate = true }
    old?.mesh.removeFromParent()
    old?.mesh.geometry.dispose()
    const fr = this.frame(p)
    const aspect = image.height / Math.max(1, image.width)
    const orient = new THREE.Euler().setFromQuaternion(fr.helper.quaternion)
    const geo = new DecalGeometry(fr.mesh, fr.point, orient, new THREE.Vector3(p.size * (p.flipH ? -1 : 1), p.size * aspect * (p.flipV ? -1 : 1), 0.25))
    const mat = (old?.mesh.material as THREE.MeshStandardMaterial | undefined) ?? new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.8 })
    mat.opacity = p.opacity
    mat.side = THREE.DoubleSide
    const mesh = new THREE.Mesh(geo, mat)
    this.scene.add(mesh)
    this.decals.set(id, { mesh, tex })
    this.dirty = true
  }

  /** Posição e escala no UV da peça do corpo (v invertido para o padrão DirectX do GTA). */
  uvOf(p: Placement, aspect: number): UvPlacement {
    const fr = this.frame(p)
    if (!fr.uv) return null
    const probe = (dir: THREE.Vector3) => {
      const q = fr.point.clone().addScaledVector(dir, 0.02)
      const hit = new THREE.Raycaster(q.clone().addScaledVector(fr.n, 0.15), fr.n.clone().negate(), 0, 0.4).intersectObject(fr.mesh, false)[0]
      return hit?.uv ? hit.uv.distanceTo(fr.uv!) / 0.02 : null
    }
    const du = probe(fr.right) ?? probe(fr.up) ?? 1
    const dv = probe(fr.up) ?? du
    return { uv: { x: fr.uv.x, y: 1 - fr.uv.y }, scale: { x: p.size * du, y: p.size * aspect * dv } }
  }

  remove(id: string) {
    const d = this.decals.get(id)
    if (!d) return
    d.mesh.removeFromParent(); d.mesh.geometry.dispose(); (d.mesh.material as THREE.Material).dispose(); d.tex.dispose()
    this.decals.delete(id)
    this.dirty = true
  }
  clearDecals() { for (const id of [...this.decals.keys()]) this.remove(id) }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.clearDecals()
    this.resize.disconnect()
    this.renderer.domElement.removeEventListener('pointerdown', this.onDown)
    this.renderer.domElement.removeEventListener('pointerup', this.onUp)
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
