// Pista de testes do Handling: o próprio .yft dirigível com física simplificada que lê os valores
// do handling.meta (velocidade, força, marchas, tração, freio, esterço, suspensão, massa).
// Não é o motor do GTA: é um modelo para comparar ajustes; os números servem de referência.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { kmh } from './handling'
import { diffuseSlot } from './viewer'

export type SimParams = Record<string, number>
export type Telemetry = { kmh: number; gear: number; rpm: number; t100: number | null; t200: number | null; brake100: number | null; drift: number; lateralG: number; auto: string | null }
export type AutoTest = 'drag' | 'brake' | 'curve'

const P = (p: SimParams, k: string, d: number) => (Number.isFinite(p[k]) ? p[k]! : d)

export class TestDrive {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(55, 1, 0.1, 3000)
  private orbit: OrbitControls
  private car = new THREE.Group()
  private body = new THREE.Group()
  private wheels: Array<{ mesh: THREE.Object3D; front: boolean; radius: number }> = []
  private keys = new Set<string>()
  private raf = 0
  private last = 0
  private resize: ResizeObserver
  private p: SimParams = {}
  // Estado
  private pos = new THREE.Vector3()
  private yaw = 0
  private speed = 0 // m/s ao longo da frente
  private slip = 0 // ângulo de deriva (rad)
  private gear = 1
  private shiftTimer = 0
  private pitch = 0
  private roll = 0
  private steer = 0
  private wheelbase = 2.6
  private free = false
  // Medições
  private runTime = 0
  private t100: number | null = null
  private t200: number | null = null
  private brakeStart: THREE.Vector3 | null = null
  private brake100: number | null = null
  private auto: { kind: AutoTest; t: number; phase: number; plateau: number } | null = null
  private lastSpeed = 0
  onTelemetry: ((t: Telemetry) => void) | null = null
  private telemetryClock = 0

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.className = 'block h-full w-full outline-none'
    this.renderer.domElement.tabIndex = 0
    host.appendChild(this.renderer.domElement)
    this.scene.background = new THREE.Color(0x161616)
    this.scene.fog = new THREE.Fog(0x161616, 150, 900)
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x222222, 1.5))
    const sun = new THREE.DirectionalLight(0xffffff, 1.6)
    sun.position.set(30, 60, 20)
    this.scene.add(sun)
    // Pista: chão, grade de 10 m e marcas a cada 100 m (bordô a cada 500 m) ao longo da reta.
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 1 }))
    ground.rotation.x = -Math.PI / 2
    this.scene.add(ground)
    const grid = new THREE.GridHelper(6000, 600, 0x2a2a2a, 0x232323)
    grid.position.y = 0.01
    this.scene.add(grid)
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(14, 3000), new THREE.MeshStandardMaterial({ color: 0x242424, roughness: 1 }))
    strip.rotation.x = -Math.PI / 2
    strip.position.set(0, 0.02, -1500)
    this.scene.add(strip)
    for (let d = 0; d <= 3000; d += 100) {
      const mark = new THREE.Mesh(new THREE.BoxGeometry(14, 0.03, d % 500 === 0 ? 0.8 : 0.3), new THREE.MeshBasicMaterial({ color: d % 500 === 0 ? 0x800020 : 0xecd3b5 }))
      mark.position.set(0, 0.03, -d)
      this.scene.add(mark)
    }
    this.car.add(this.body)
    this.scene.add(this.car)
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement)
    this.orbit.enabled = false
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.renderer.domElement.addEventListener('keydown', this.onKey)
    this.renderer.domElement.addEventListener('keyup', this.onKeyUp)
    this.renderer.domElement.addEventListener('blur', () => this.keys.clear())
    this.fit()
    this.last = performance.now()
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - this.last) / 1000)
      this.last = now
      this.step(dt)
      this.renderer.render(this.scene, this.camera)
    }
    this.raf = requestAnimationFrame(loop)
  }

  private fit() {
    const w = Math.max(1, this.host.clientWidth)
    const h = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  focus() { this.renderer.domElement.focus() }

  private onKey = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase()
    if (['w', 'a', 's', 'd', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault()
    if (k === 'r') this.reset()
    if (k === 'shift' && !this.keys.has('shift')) { this.free = !this.free; this.orbit.enabled = this.free; if (this.free) this.orbit.target.copy(this.car.position) }
    this.keys.add(k)
    if (this.auto && ['w', 's', 'a', 'd', ' '].includes(k)) this.auto = null
  }
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.key.toLowerCase()) }

  async load(glb: ArrayBuffer, maps: Map<string, Uint8Array>) {
    this.body.clear()
    for (const w of this.wheels) w.mesh.removeFromParent()
    this.wheels = []
    const scene = (await new GLTFLoader().parseAsync(glb, '')).scene
    const textures = new Map<string, THREE.Texture>()
    for (const [slot, png] of maps) {
      const url = URL.createObjectURL(new Blob([new Uint8Array(png)], { type: 'image/png' }))
      try {
        const t = await new THREE.TextureLoader().loadAsync(url)
        t.flipY = false
        t.colorSpace = THREE.SRGBColorSpace
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        textures.set(slot, t)
      } finally { URL.revokeObjectURL(url) }
    }
    const wheelMeshes: THREE.Mesh[] = []
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const slot = diffuseSlot(((m.userData as { textures?: string[] }).textures ?? []).map((t) => t.toLowerCase()))
      const map = slot ? textures.get(slot) ?? null : null
      if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals()
      m.material = new THREE.MeshStandardMaterial({ color: map ? 0xffffff : 0xb8b8b8, map, metalness: 0, roughness: 0.7, side: THREE.DoubleSide })
      if (/^wheel_[lr][fmr]\d?#/i.test(m.name)) wheelMeshes.push(m)
    })
    // Carro com o chão em y = 0 (pneus no asfalto).
    const box = new THREE.Box3().setFromObject(scene)
    scene.position.y = -box.min.y
    this.body.add(scene)
    scene.updateMatrixWorld(true)
    // Rodas: cada malha gira no próprio centro; saem da carroceria (que inclina) e ficam no carro.
    const fronts: number[] = []
    const rears: number[] = []
    for (const m of wheelMeshes) {
      const wb = new THREE.Box3().setFromObject(m)
      const c = wb.getCenter(new THREE.Vector3())
      const pivot = new THREE.Group()
      pivot.position.copy(c)
      this.car.add(pivot)
      pivot.attach(m)
      const front = /^wheel_[lr]f/i.test(m.name)
      ;(front ? fronts : rears).push(c.z)
      this.wheels.push({ mesh: pivot, front, radius: Math.max(0.2, (wb.max.y - wb.min.y) / 2) })
    }
    if (fronts.length && rears.length) this.wheelbase = Math.max(1.5, Math.abs(Math.min(...fronts) - Math.max(...rears)))
    this.reset()
  }

  setParams(p: SimParams) {
    this.p = p
    this.body.position.y = Math.max(-0.2, Math.min(0.4, P(p, 'fSuspensionRaise', 0)))
    this.gear = Math.min(this.gear, Math.max(1, Math.round(P(p, 'nInitialDriveGears', 6))))
  }

  reset() {
    this.pos.set(0, 0, 0)
    this.yaw = 0
    this.speed = 0
    this.slip = 0
    this.gear = 1
    this.runTime = 0
    this.t100 = null
    this.t200 = null
    this.brake100 = null
    this.brakeStart = null
    this.camera.position.set(6, 3, 9)
  }

  startAuto(kind: AutoTest) { this.reset(); this.auto = { kind, t: 0, phase: 0, plateau: 0 }; this.focus() }

  private step(dt: number) {
    const p = this.p
    const top = kmh(P(p, 'fInitialDriveMaxFlatVel', 150)) / 3.6
    const gears = Math.max(1, Math.round(P(p, 'nInitialDriveGears', 6)))
    const force = P(p, 'fInitialDriveForce', 0.3)
    const brakeF = P(p, 'fBrakeForce', 1)
    const hand = P(p, 'fHandBrakeForce', 0.7)
    const lock = THREE.MathUtils.degToRad(P(p, 'fSteeringLock', 40))
    const gripMax = P(p, 'fTractionCurveMax', 2.4)
    const gripMin = P(p, 'fTractionCurveMin', 2.1)
    const lateralMax = THREE.MathUtils.degToRad(P(p, 'fTractionCurveLateral', 22))
    const rearBias = 1 - P(p, 'fDriveBiasFront', 0)
    const lowLoss = P(p, 'fLowSpeedTractionLossMult', 1)
    const mass = P(p, 'fMass', 1500)
    const susp = P(p, 'fSuspensionForce', 2.2)
    const arb = P(p, 'fAntiRollBarForce', 0.8)
    const inertia = P(p, 'fDriveInertia', 1)

    // Entrada (teclado ou teste automático).
    let throttle = this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0
    let brake = this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0
    let steerIn = (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0) - (this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0)
    let handbrake = this.keys.has(' ')
    if (this.auto) {
      const a = this.auto
      a.t += dt
      throttle = 0; brake = 0; steerIn = 0; handbrake = false
      if (a.kind === 'drag') {
        throttle = 1
        a.plateau = Math.abs(this.speed - this.lastSpeed) / dt < 0.05 ? a.plateau + dt : 0
        if (a.plateau > 2 || a.t > 45) this.auto = null
      } else if (a.kind === 'brake') {
        if (a.phase === 0) { throttle = 1; if (this.speed * 3.6 >= 100) a.phase = 1 }
        else { brake = 1; if (this.speed < 0.1) this.auto = null }
      } else {
        // Curva: segura ~80 km/h e esterça pela metade.
        throttle = this.speed * 3.6 < 80 ? 1 : 0.15
        steerIn = a.t > 3 ? 0.6 : 0
        if (a.t > 14) this.auto = null
      }
    }

    // Marchas: cada uma vai até top·g/n; troca com pausa (embreagem).
    const gearTop = (g: number) => (top * g) / gears
    const rpm = Math.min(1, Math.max(0.15, this.speed / Math.max(0.1, gearTop(this.gear))))
    if (this.shiftTimer > 0) this.shiftTimer -= dt
    else if (rpm > 0.97 && this.gear < gears && throttle > 0) { this.gear++; this.shiftTimer = 0.35 / Math.max(0.5, P(p, 'fClutchChangeRateScaleUpShift', 3)) * 3 }
    else if (this.gear > 1 && this.speed < gearTop(this.gear - 1) * 0.75) { this.gear--; this.shiftTimer = 0.25 / Math.max(0.5, P(p, 'fClutchChangeRateScaleDownShift', 3)) * 3 }

    // Longitudinal.
    let accel = 0
    if (throttle > 0 && this.shiftTimer <= 0 && this.speed >= -0.5) {
      const torque = 0.75 + 0.35 * Math.sin(Math.PI * rpm) // curva simples de torque
      accel += force * 26 * throttle * torque * (1 - Math.pow(Math.min(1, this.speed / top), 3)) * (0.8 + 0.2 * inertia)
    }
    if (brake > 0) accel -= this.speed > 0.5 ? brakeF * 9.81 * brake : 4 * brake // ré
    if (handbrake) accel -= Math.sign(this.speed) * hand * 4
    accel -= this.speed * 0.02 + Math.sign(this.speed) * 0.15 // rolagem e arrasto leve
    this.lastSpeed = this.speed
    this.speed = Math.max(-8, Math.min(top * 1.02, this.speed + accel * dt))
    if (throttle === 0 && brake === 0 && Math.abs(this.speed) < 0.2) this.speed = 0

    // Direção: esterço diminui com a velocidade; aderência lateral limita a curva.
    const steerTarget = steerIn * lock / (1 + Math.abs(this.speed) / 25)
    this.steer += (steerTarget - this.steer) * Math.min(1, dt * 8)
    const v = this.speed
    let yawRate = (v * Math.tan(this.steer)) / this.wheelbase
    const lateralNeed = Math.abs(v * yawRate)
    const grip = (handbrake ? gripMin * 0.55 : gripMax) * 9.81
    // Saída de traseira: excesso de lateral + tração traseira + acelerador + perda em baixa.
    const excess = Math.max(0, lateralNeed - grip) / grip
    const power = throttle * rearBias * (v < 15 ? lowLoss : 1) * 0.6
    const slipTarget = Math.sign(this.steer || this.slip) * Math.min(lateralMax * 2, (excess + (handbrake ? 0.6 : 0) + (lateralNeed > grip * 0.8 ? power : 0)) * lateralMax)
    this.slip += (slipTarget - this.slip) * Math.min(1, dt * (Math.abs(slipTarget) > Math.abs(this.slip) ? 3 : gripMin * 1.2))
    if (lateralNeed > grip) yawRate *= grip / lateralNeed + Math.abs(this.slip) * 0.6
    this.yaw += yawRate * dt
    const dir = this.yaw + this.slip
    this.pos.x -= Math.sin(dir) * v * dt
    this.pos.z -= Math.cos(dir) * v * dt
    this.car.position.copy(this.pos)
    this.car.rotation.y = this.yaw

    // Carroceria: mergulho/levantada e rolagem pela suspensão e barra estabilizadora (massa pesa).
    const massK = Math.sqrt(mass / 1500)
    const lat = v * yawRate
    this.pitch += ((accel * 0.004 * massK) / susp - this.pitch) * Math.min(1, dt * 6)
    this.roll += ((-lat * 0.006 * massK) / (susp * 0.5 + arb) - this.roll) * Math.min(1, dt * 6)
    this.body.rotation.x = this.pitch
    this.body.rotation.z = this.roll
    // Rodas giram com a velocidade; dianteiras esterçam.
    for (const w of this.wheels) {
      w.mesh.rotation.order = 'YXZ'
      w.mesh.rotation.x -= (v * dt) / w.radius
      w.mesh.rotation.y = w.front ? this.steer : 0
    }

    // Medições: 0–100, 0–200, frenagem 100–0.
    const kmhNow = v * 3.6
    if (throttle > 0 && this.runTime === 0 && kmhNow < 1) this.runTime = 0.0001
    if (this.runTime > 0) {
      this.runTime += dt
      if (this.t100 === null && kmhNow >= 100) this.t100 = this.runTime
      if (this.t200 === null && kmhNow >= 200) this.t200 = this.runTime
    }
    if (brake > 0 && !this.brakeStart && kmhNow >= 99) this.brakeStart = this.pos.clone()
    if (this.brakeStart && brake === 0 && kmhNow > 1) this.brakeStart = null
    if (this.brakeStart && kmhNow < 0.5) { this.brake100 = this.brakeStart.distanceTo(this.pos); this.brakeStart = null }
    if (kmhNow < 0.5 && throttle === 0) this.runTime = 0

    // Câmera de perseguição (Shift = câmera livre).
    if (this.free) { this.orbit.target.lerp(this.car.position, 0.2); this.orbit.update() }
    else {
      const behind = new THREE.Vector3(Math.sin(this.yaw) * 7, 2.6, Math.cos(this.yaw) * 7).add(this.car.position)
      this.camera.position.lerp(behind, Math.min(1, dt * 4))
      this.camera.lookAt(this.car.position.x, this.car.position.y + 0.8, this.car.position.z)
    }

    this.telemetryClock += dt
    if (this.telemetryClock > 0.1 && this.onTelemetry) {
      this.telemetryClock = 0
      this.onTelemetry({ kmh: Math.abs(kmhNow), gear: v < -0.1 ? -1 : this.gear, rpm, t100: this.t100, t200: this.t200, brake100: this.brake100, drift: THREE.MathUtils.radToDeg(Math.abs(this.slip)), lateralG: Math.abs(lat) / 9.81, auto: this.auto?.kind ?? null })
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resize.disconnect()
    this.renderer.domElement.removeEventListener('keydown', this.onKey)
    this.renderer.domElement.removeEventListener('keyup', this.onKeyUp)
    this.orbit.dispose()
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } })
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
