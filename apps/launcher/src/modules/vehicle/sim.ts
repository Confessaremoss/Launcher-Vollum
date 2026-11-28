// Pista de testes do Handling. Modelo de bicicleta (dois eixos) com atrito por ângulo de deriva,
// círculo de atrito no eixo de tração, câmbio com corte, freio de mão e transferência de peso, tudo
// lido do handling.meta. Não é o motor do GTA, mas segue a mesma lógica dos parâmetros.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { kmh } from './handling'
import { diffuseSlot } from './viewer'

export type SimParams = Record<string, number>
export type Telemetry = { kmh: number; gear: number; rpm: number; t100: number | null; t200: number | null; brake100: number | null; drift: number; lateralG: number; auto: string | null; cam: CamMode }
export type AutoTest = 'drag' | 'brake' | 'curve'
export type CamMode = 'chase' | 'hood' | 'side' | 'orbit'
const CAMS: CamMode[] = ['chase', 'hood', 'side', 'orbit']
const G = 9.81
const P = (p: SimParams, k: string, d: number) => (Number.isFinite(p[k]) ? p[k]! : d)

/** Placa de texto (marcas de distância). */
function label(text: string, color: string): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 96
  const g = c.getContext('2d')!
  g.fillStyle = color
  g.font = '600 64px Consolas, monospace'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 128, 48)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.5), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }))
  m.rotation.x = -Math.PI / 2
  return m
}

export class TestDrive {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(55, 1, 0.1, 3000)
  private orbit: OrbitControls
  private car = new THREE.Group() // posição e rumo (no chão)
  private body = new THREE.Group() // carroceria: altura, mergulho e rolagem
  private wheels: Array<{ pivot: THREE.Group; spinner: THREE.Group; front: boolean; radius: number }> = []
  private keys = new Set<string>()
  private raf = 0
  private last = 0
  private resize: ResizeObserver
  private p: SimParams = {}
  // Estado (mundo: X direita, Z para trás; o carro anda para -Z com rumo 0).
  private x = 0
  private z = 0
  private heading = 0
  private u = 0 // velocidade longitudinal (m/s, + para frente)
  private v = 0 // velocidade lateral (m/s, + para a direita)
  private r = 0 // velocidade de giro (rad/s, + vira à esquerda)
  private grip = 8 // aderência lateral atual (1/s)
  private delta = 0 // esterço (rad, + à esquerda)
  private gear = 1
  private shift = 0
  private rpm = 0.2
  private pitch = 0
  private roll = 0
  private ax = 0
  private ay = 0
  private wheelbase = 2.6
  private camMode: CamMode = 'chase'
  private camPos = new THREE.Vector3(0, 3, 8)
  private camVel = new THREE.Vector3()
  // Medições
  private runTime = 0
  private t100: number | null = null
  private t200: number | null = null
  private brakeFrom: { x: number; z: number } | null = null
  private brake100: number | null = null
  private auto: { kind: AutoTest; t: number; phase: number; plateau: number; prevU: number } | null = null
  onTelemetry: ((t: Telemetry) => void) | null = null
  private clock = 0

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.className = 'block h-full w-full outline-none'
    this.renderer.domElement.tabIndex = 0
    host.appendChild(this.renderer.domElement)
    this.scene.background = new THREE.Color(0x161616)
    this.scene.fog = new THREE.Fog(0x161616, 200, 1100)
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x202020, 1.5))
    const sun = new THREE.DirectionalLight(0xffffff, 1.7)
    sun.position.set(40, 80, 30)
    this.scene.add(sun)
    this.buildTrack()
    this.car.add(this.body)
    this.scene.add(this.car)
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement)
    this.orbit.enabled = false
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    const el = this.renderer.domElement
    el.addEventListener('keydown', this.onKey)
    el.addEventListener('keyup', this.onKeyUp)
    el.addEventListener('blur', () => this.keys.clear())
    this.fit()
    this.last = performance.now()
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - this.last) / 1000)
      this.last = now
      for (let i = 0; i < 4; i++) this.physics(dt / 4)
      this.visuals(dt)
      this.renderer.render(this.scene, this.camera)
    }
    this.raf = requestAnimationFrame(loop)
  }

  /** Pista: asfalto, faixas, marcas 0/100/200/400 m (arrancada) e cones de slalom. */
  private buildTrack() {
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 1 }))
    grass.rotation.x = -Math.PI / 2
    this.scene.add(grass)
    const grid = new THREE.GridHelper(6000, 300, 0x262626, 0x202020)
    grid.position.y = 0.005
    this.scene.add(grid)
    const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(18, 2400), new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.95 }))
    asphalt.rotation.x = -Math.PI / 2
    asphalt.position.set(0, 0.01, -1100)
    this.scene.add(asphalt)
    const white = new THREE.MeshBasicMaterial({ color: 0xecd3b5 })
    const wine = new THREE.MeshBasicMaterial({ color: 0x800020 })
    for (const x of [-8.6, 8.6]) {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 2400), white)
      edge.rotation.x = -Math.PI / 2
      edge.position.set(x, 0.02, -1100)
      this.scene.add(edge)
    }
    for (let d = -40; d < 2300; d += 12) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 5), white)
      dash.rotation.x = -Math.PI / 2
      dash.position.set(0, 0.02, -d)
      this.scene.add(dash)
    }
    for (const d of [0, 100, 200, 400, 800, 1000, 1600, 2000]) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(18, d === 0 || d === 400 ? 0.8 : 0.35), d === 0 || d === 400 ? wine : white)
      line.rotation.x = -Math.PI / 2
      line.position.set(0, 0.025, -d)
      this.scene.add(line)
      const t = label(`${d} m`, d === 400 ? '#800020' : '#ECD3B5')
      t.position.set(-11.5, 0.03, -d)
      this.scene.add(t)
    }
    // Slalom: cones a cada 18 m entre 450 e 700 m, alternando lados.
    const coneGeo = new THREE.ConeGeometry(0.3, 0.75, 16)
    const coneMat = new THREE.MeshStandardMaterial({ color: 0x800020, roughness: 0.6 })
    for (let i = 0; i < 14; i++) {
      const c = new THREE.Mesh(coneGeo, coneMat)
      c.position.set(i % 2 ? 2.5 : -2.5, 0.375, -(450 + i * 18))
      this.scene.add(c)
    }
  }

  private fit() {
    const w = Math.max(1, this.host.clientWidth)
    const h = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  focus() { this.renderer.domElement.focus() }
  nextCamera() { this.setCamera(CAMS[(CAMS.indexOf(this.camMode) + 1) % CAMS.length]!) }
  setCamera(m: CamMode) {
    this.camMode = m
    this.orbit.enabled = m === 'orbit'
    if (m === 'orbit') this.orbit.target.copy(this.car.position)
  }

  private onKey = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase()
    if (['w', 'a', 's', 'd', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault()
    if (k === 'r') this.reset()
    if (k === 'c' && !e.repeat) this.nextCamera()
    if (k === 'shift' && !e.repeat) this.setCamera(this.camMode === 'orbit' ? 'chase' : 'orbit')
    if (this.auto && ['w', 's', 'a', 'd', ' '].includes(k)) this.auto = null
    this.keys.add(k)
  }
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.key.toLowerCase()) }

  async load(glb: ArrayBuffer, maps: Map<string, Uint8Array>) {
    this.body.clear()
    for (const w of this.wheels) w.pivot.removeFromParent()
    this.wheels = []
    const model = (await new GLTFLoader().parseAsync(glb, '')).scene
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
    model.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const slot = diffuseSlot(((m.userData as { textures?: string[] }).textures ?? []).map((t) => t.toLowerCase()))
      const map = slot ? textures.get(slot) ?? null : null
      if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals()
      m.material = new THREE.MeshStandardMaterial({ color: map ? 0xffffff : 0xb8b8b8, map, metalness: 0, roughness: 0.7, side: THREE.DoubleSide })
      if (/^wheel_[lr][fmr]\d?#/i.test(m.name)) wheelMeshes.push(m)
    })
    // Frente do carro: eixo dianteiro (wheel_?f) do lado -Z; se vier ao contrário, gira 180°.
    model.updateMatrixWorld(true)
    const zOf = (re: RegExp) => { const l = wheelMeshes.filter((m) => re.test(m.name)).map((m) => new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()).z); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null }
    const fz = zOf(/^wheel_[lr]f/i)
    const rz = zOf(/^wheel_[lr]r/i)
    if (fz !== null && rz !== null && fz > rz) model.rotation.y = Math.PI
    if (fz !== null && rz !== null) this.wheelbase = Math.max(1.6, Math.abs(fz - rz))
    // Centraliza em X/Z e encosta os pneus em Y = 0.
    model.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(model)
    const c = box.getCenter(new THREE.Vector3())
    model.position.set(-c.x, -box.min.y, -c.z)
    this.body.add(model)
    model.updateMatrixWorld(true)
    // Cada roda: pivô no centro do cubo (esterço em Y) + "spinner" (giro em X); geometria recentrada.
    for (const m of wheelMeshes) {
      const wb = new THREE.Box3().setFromObject(m)
      const center = wb.getCenter(new THREE.Vector3())
      const pivot = new THREE.Group()
      const spinner = new THREE.Group()
      pivot.position.copy(center)
      pivot.add(spinner)
      this.car.add(pivot)
      this.car.updateMatrixWorld(true)
      spinner.attach(m)
      const front = /^wheel_[lr]f/i.test(m.name)
      this.wheels.push({ pivot, spinner, front, radius: Math.max(0.2, (wb.max.y - wb.min.y) / 2) })
    }
    this.reset()
  }

  setParams(p: SimParams) {
    this.p = p
    this.gear = Math.min(this.gear, Math.max(1, Math.round(P(p, 'nInitialDriveGears', 6))))
  }

  reset() {
    this.x = 0; this.z = 0; this.heading = 0
    this.u = 0; this.v = 0; this.r = 0; this.delta = 0; this.grip = 8
    this.gear = 1; this.shift = 0; this.rpm = 0.2
    this.runTime = 0; this.t100 = null; this.t200 = null; this.brake100 = null; this.brakeFrom = null
    this.camPos.set(0, 3, 9)
    this.camVel.set(0, 0, 0)
  }

  startAuto(kind: AutoTest) { this.reset(); this.auto = { kind, t: 0, phase: 0, plateau: 0, prevU: 0 }; this.focus() }

  private physics(dt: number) {
    const p = this.p
    const m = Math.max(200, P(p, 'fMass', 1500))
    const top = kmh(P(p, 'fInitialDriveMaxFlatVel', 150)) / 3.6
    const gears = Math.max(1, Math.round(P(p, 'nInitialDriveGears', 6)))
    const driveForce = P(p, 'fInitialDriveForce', 0.3)
    const biasFront = THREE.MathUtils.clamp(P(p, 'fDriveBiasFront', 0), 0, 1)
    const muMax = P(p, 'fTractionCurveMax', 2.4)
    const muMin = P(p, 'fTractionCurveMin', 2.1)
    const peak = THREE.MathUtils.degToRad(Math.max(5, P(p, 'fTractionCurveLateral', 22)))
    const lowLoss = P(p, 'fLowSpeedTractionLossMult', 1)
    const tractionFront = THREE.MathUtils.clamp(P(p, 'fTractionBiasFront', 0.48), 0.2, 0.8)
    const brakeF = P(p, 'fBrakeForce', 1)
    const brakeBiasFront = THREE.MathUtils.clamp(P(p, 'fBrakeBiasFront', 0.6), 0, 1)
    const hand = P(p, 'fHandBrakeForce', 0.7)
    const lock = THREE.MathUtils.degToRad(P(p, 'fSteeringLock', 40))
    const inertia = Math.max(0.1, P(p, 'fDriveInertia', 1))
    const upRate = Math.max(0.3, P(p, 'fClutchChangeRateScaleUpShift', 3))
    const downRate = Math.max(0.3, P(p, 'fClutchChangeRateScaleDownShift', 3))
    // Centro de massa: Y do vecCentreOfMassOffset desloca a carga entre os eixos.
    const comY = P(p, 'comY', 0)
    const a = THREE.MathUtils.clamp(this.wheelbase / 2 - comY, 0.3, this.wheelbase - 0.3) // CG → eixo dianteiro
    const b = this.wheelbase - a

    // Entrada.
    let throttle = this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0
    let brake = this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0
    let steerIn = (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0) - (this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0)
    let handbrake = this.keys.has(' ')
    if (this.auto) {
      const A = this.auto
      A.t += dt
      throttle = 0; brake = 0; steerIn = 0; handbrake = false
      if (A.kind === 'drag') {
        throttle = 1
        A.plateau = Math.abs(this.u - A.prevU) / dt < 0.08 && this.u > 5 ? A.plateau + dt : 0
        if (A.plateau > 2.5 || A.t > 60) this.auto = null
      } else if (A.kind === 'brake') {
        if (A.phase === 0) { throttle = 1; if (this.u * 3.6 >= 100) A.phase = 1 }
        else { brake = 1; if (this.u < 0.1) this.auto = null }
      } else {
        throttle = this.u * 3.6 < 80 ? 1 : 0.2
        steerIn = A.t > 4 ? 0.55 : 0
        if (A.t > 16) this.auto = null
      }
      if (this.auto) this.auto.prevU = this.u
    }

    // Direção: esterço máximo cai com a velocidade; soltando A/D volta ao centro em < 0,25 s.
    const maxSteer = lock / (1 + Math.max(0, this.u) / 18)
    const target = steerIn * maxSteer
    const rate = steerIn === 0 ? lock / 0.2 : 2.2 * lock
    this.delta += THREE.MathUtils.clamp(target - this.delta, -rate * dt, rate * dt)

    // Câmbio: cada marcha até top·g/n; troca com corte (sem força) e queda de giro.
    const gearTop = (g: number) => (top * g) / gears
    const rpmNow = THREE.MathUtils.clamp(Math.abs(this.u) / gearTop(this.gear), 0, 1.05)
    this.rpm += (Math.max(0.18, rpmNow) - this.rpm) * Math.min(1, dt * 12 / inertia)
    if (this.shift > 0) this.shift -= dt
    else if (rpmNow >= 0.98 && this.gear < gears && throttle > 0) { this.gear++; this.shift = 0.55 / upRate; this.rpm *= (this.gear - 1) / this.gear }
    else if (this.gear > 1 && Math.abs(this.u) < gearTop(this.gear - 1) * 0.8) { this.gear--; this.shift = 0.4 / downRate }

    // Longitudinal: curva de torque, mais força nas marchas baixas, arrasto que trava na final.
    const torque = 0.78 + 0.3 * Math.sin(Math.PI * Math.min(1, this.rpm))
    const gearMult = 1 + (gears - this.gear) * 0.08
    const limiter = this.gear === gears && rpmNow >= 1 ? 0 : 1
    const muG = muMax * G * 0.55 // aderência máxima (~1,3 g com fTractionCurveMax 2,4)
    let fDrive = this.shift > 0 || this.u < -0.5 ? 0 : throttle * driveForce * m * G * 2.65 * torque * gearMult * limiter
    fDrive = Math.min(fDrive, muG * m * (biasFront > 0.6 ? 0.6 : 0.75)) // patina em vez de acelerar além da aderência
    const dragC = (driveForce * m * G * 2.65 * (0.78 + 0.3 * Math.sin(Math.PI))) / (top * top)
    const fDrag = dragC * this.u * Math.abs(this.u) + Math.sign(this.u) * m * 0.015 * G
    let fBrake = 0
    if (brake > 0) {
      if (this.u > 0.5) fBrake = Math.min(brakeF * m * G * 0.95, muG * m) * brake
      else fDrive = -m * 3.2 * brake // ré
    }
    if (handbrake) fBrake += hand * m * G * 0.35
    const du = (fDrive - Math.sign(this.u) * fBrake - fDrag) / m
    const uPrev = this.u
    this.u += du * dt
    if (fBrake > 0 && Math.sign(this.u) !== Math.sign(uPrev) && uPrev !== 0) this.u = 0 // freio não dá ré

    // Aderência lateral: firme sem freio de mão (o carro segue as rodas); cai para fTractionCurveMin
    // com freio de mão ou arrancada forte em tração traseira, e volta sozinha ao soltar.
    const gripFull = muMax * (1.2 + 3.4 * tractionFront) * (22 / Math.max(5, THREE.MathUtils.radToDeg(peak)))
    const burnout = throttle > 0 && biasFront < 0.3 && this.u < 15 ? Math.min(0.7, 0.35 * lowLoss * (1 - this.u / 15)) : 0
    // Freio puxado para trás (fBrakeBiasFront baixo) solta a traseira na frenagem.
    const rearLock = brake > 0 && this.u > 5 && brakeBiasFront < 0.4 ? 0.3 : 0
    const loose = handbrake ? 1 : Math.max(burnout, rearLock)
    const gripTarget = gripFull * (1 - loose) + muMin * 0.6 * loose
    this.grip += (gripTarget - this.grip) * Math.min(1, dt * (gripTarget > this.grip ? 3 : 12))
    this.v *= Math.exp(-this.grip * dt)

    // Giro (bicicleta / Ackermann): yaw = vFrente / raio, raio = entre-eixos / sen(esterço).
    // Parado não gira; em alta o giro fica limitado pela aderência (não vira pião).
    if (Math.abs(this.u) < 0.3) {
      this.r = 0
    } else {
      let targetYaw = (this.u * Math.sin(this.delta)) / this.wheelbase
      const yawMax = muG / Math.abs(this.u)
      if (!handbrake) targetYaw = THREE.MathUtils.clamp(targetYaw, -yawMax, yawMax)
      else targetYaw *= 1.5 // freio de mão: a traseira solta e o carro gira mais
      // Centro de massa à frente (b > a) responde mais devagar (sai de frente).
      const resp = (6 + this.grip * 0.4) * THREE.MathUtils.clamp(a / b, 0.7, 1.3)
      this.r += (targetYaw - this.r) * Math.min(1, resp * dt)
    }
    const dHeading = this.r * dt

    // Velocidade no mundo com os eixos ANTES do giro; no passo seguinte ela é decomposta de novo nos
    // eixos novos: o que sobrar de lateral é o "escorregão", e a aderência acima o apaga.
    const s0 = Math.sin(this.heading), c0 = Math.cos(this.heading)
    const vx = -s0 * this.u + c0 * this.v
    const vz = -c0 * this.u - s0 * this.v
    this.heading += dHeading
    this.x += vx * dt
    this.z += vz * dt
    const s1 = Math.sin(this.heading), c1 = Math.cos(this.heading)
    this.u = -s1 * vx - c1 * vz
    this.v = c1 * vx - s1 * vz
    if (Math.abs(this.u) < 0.05 && throttle === 0 && brake === 0) { this.u = 0; this.v *= 0.5 }

    this.ax = du
    this.ay = this.u * this.r

    // Medições.
    const kmhNow = this.u * 3.6
    if (throttle > 0 && this.runTime === 0 && kmhNow < 1) this.runTime = 1e-4
    if (this.runTime > 0) {
      this.runTime += dt
      if (this.t100 === null && kmhNow >= 100) this.t100 = this.runTime
      if (this.t200 === null && kmhNow >= 200) this.t200 = this.runTime
    }
    if (brake > 0 && !this.brakeFrom && kmhNow >= 99 && kmhNow <= 103) this.brakeFrom = { x: this.x, z: this.z }
    if (this.brakeFrom && brake === 0) this.brakeFrom = null
    if (this.brakeFrom && kmhNow < 0.5) { this.brake100 = Math.hypot(this.x - this.brakeFrom.x, this.z - this.brakeFrom.z); this.brakeFrom = null }
    if (kmhNow < 0.5 && throttle === 0) this.runTime = 0
  }

  private visuals(dt: number) {
    const p = this.p
    const susp = Math.max(0.3, P(p, 'fSuspensionForce', 2.2))
    const arb = P(p, 'fAntiRollBarForce', 0.8)
    const raise = THREE.MathUtils.clamp(P(p, 'fSuspensionRaise', 0), -0.2, 0.4)
    this.car.position.set(this.x, 0, this.z)
    this.car.rotation.y = this.heading
    // Altura estática + mergulho/levantada (aceleração) e rolagem (curva), mais duros com mais força.
    this.pitch += ((-this.ax * 0.0045) / susp - this.pitch) * Math.min(1, dt * 7)
    this.roll += ((this.ay * 0.006) / (susp * 0.6 + arb) - this.roll) * Math.min(1, dt * 7)
    this.body.position.y = raise
    this.body.rotation.set(this.pitch, 0, this.roll)
    for (const w of this.wheels) {
      w.pivot.rotation.y = w.front ? this.delta : 0
      w.spinner.rotation.x -= (this.u * dt) / w.radius
    }
    this.clock += dt
    if (this.clock > 0.1 && this.onTelemetry) {
      this.clock = 0
      const drift = Math.abs(THREE.MathUtils.radToDeg(Math.atan2(this.v, Math.max(1, Math.abs(this.u)))))
      this.onTelemetry({ kmh: Math.abs(this.u * 3.6), gear: this.u < -0.3 ? -1 : this.gear, rpm: Math.min(1, this.rpm), t100: this.t100, t200: this.t200, brake100: this.brake100, drift, lateralG: Math.abs(this.ay) / G, auto: this.auto?.kind ?? null, cam: this.camMode })
    }
    // Câmeras.
    const fwd = new THREE.Vector3(-Math.sin(this.heading), 0, -Math.cos(this.heading))
    const right = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading))
    const carPos = this.car.position
    if (this.camMode === 'orbit') { this.orbit.target.lerp(carPos, 0.15); this.orbit.update(); return }
    if (this.camMode === 'hood') {
      this.camera.position.copy(carPos).addScaledVector(fwd, 0.6).setY(1.35 + raise)
      this.camera.lookAt(carPos.clone().addScaledVector(fwd, 20).setY(1))
      return
    }
    const want = this.camMode === 'side'
      ? carPos.clone().addScaledVector(right, 7).setY(1.6)
      : carPos.clone().addScaledVector(fwd, -7.5).setY(2.8)
    // Mola amortecida: segue sem grudar.
    const k = 38
    const damp = 2 * Math.sqrt(k)
    const acc = want.clone().sub(this.camPos).multiplyScalar(k).addScaledVector(this.camVel, -damp)
    this.camVel.addScaledVector(acc, dt)
    this.camPos.addScaledVector(this.camVel, dt)
    this.camera.position.copy(this.camPos)
    this.camera.lookAt(carPos.x, 0.9, carPos.z)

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
