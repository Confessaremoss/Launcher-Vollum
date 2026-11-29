// Simulador de controlador de sirene (Web Audio, sem arquivos de som): tons Wail, Yelp, Piercer e Hi-Lo,
// Manual (rotor que sobe enquanto pressionado e desce ao soltar), Siren Brake, Air Horn, Manual Peak/Hold,
// PA com microfone (Push-to-Talk), Mute/Stand-by, volume, pitch e velocidade.
// Só preview no Launcher: o som dentro do FiveM vem do banco do jogo (audioNameHash).

export type Tone = 'off' | 'wail' | 'yelp' | 'piercer' | 'hilo'
export type HornMode = 'interrupt' | 'overlay'

/** Faixa de frequência e ritmo de cada tom (valores típicos de sirenes eletrônicas de 100 W). */
export const TONES: Record<Exclude<Tone, 'off'>, { label: string; low: number; high: number; hz: number; shape: OscillatorType; hint: string }> = {
  wail: { label: 'Wail', low: 650, high: 1650, hz: 0.22, shape: 'triangle', hint: 'Uivo: sobe e desce devagar (~4,5 s por ciclo)' },
  yelp: { label: 'Yelp', low: 650, high: 1650, hz: 3.2, shape: 'triangle', hint: 'Rápido: ~3 ciclos por segundo' },
  piercer: { label: 'Piercer', low: 750, high: 1700, hz: 11, shape: 'triangle', hint: 'Phaser / Priority: varredura ultra-rápida (~11/s)' },
  hilo: { label: 'Hi-Lo', low: 590, high: 870, hz: 0.95, shape: 'square', hint: 'Dois tons alternados (padrão europeu / ambulância)' },
}
const MANUAL = { low: 0, high: 1650, up: 1.1, down: 2.6, brake: 0.18 }

export class SirenEngine {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private mute!: GainNode
  private bus!: GainNode
  private toneGain!: GainNode
  private osc!: OscillatorNode
  private osc2!: OscillatorNode
  private lfo!: OscillatorNode
  private depth!: GainNode
  private manualGain!: GainNode
  private manualOsc!: OscillatorNode
  private hornGain!: GainNode
  private micNodes: { stream: MediaStream; src: MediaStreamAudioSourceNode; gain: GainNode } | null = null
  private lfoStart = 0
  tone: Tone = 'off'
  hornMode: HornMode = 'interrupt'
  private volume = 0.7
  private pitch = 1
  private speed = 1
  private muted = false
  private horn = false
  private peak = false
  private talk = false
  private manualDown = false
  /** Rotor do Manual: frequência atual (Hz), integrada no tempo como uma sirene mecânica. */
  private rotor = 0
  private rotorTimer = 0
  private lastTick = 0

  get running() { return !!this.ctx && this.ctx.state === 'running' }

  /** Liga o painel (cria o grafo de áudio no primeiro clique: o navegador exige gesto do usuário). */
  async powerOn() {
    if (!this.ctx) this.build()
    await this.ctx!.resume()
    this.applyGains(0.05)
    window.clearInterval(this.rotorTimer)
    this.lastTick = 0
    this.rotorTimer = window.setInterval(() => this.tickRotor(), 20)
  }

  async powerOff() {
    window.clearInterval(this.rotorTimer)
    this.setTone('off')
    this.setHorn(false)
    this.setPeak(false)
    this.setManual(false)
    this.rotor = 0
    await this.setTalk(false)
    if (this.ctx) { this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); await new Promise((r) => setTimeout(r, 80)); await this.ctx.suspend() }
  }

  async dispose() {
    await this.powerOff().catch(() => {})
    this.micNodes?.stream.getTracks().forEach((t) => t.stop())
    this.micNodes = null
    await this.ctx?.close().catch(() => {})
    this.ctx = null
  }

  private build() {
    const ctx = new AudioContext({ latencyHint: 'interactive' })
    this.ctx = ctx
    // Saída: bus → mute → master → limitador → alto-falante.
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -6
    limiter.knee.value = 0
    limiter.ratio.value = 20
    limiter.attack.value = 0.002
    limiter.release.value = 0.1
    this.master = ctx.createGain()
    this.mute = ctx.createGain()
    this.bus = ctx.createGain()
    this.master.gain.value = 0
    this.bus.connect(this.mute).connect(this.master).connect(limiter).connect(ctx.destination)

    // "Corneta" do alto-falante de sirene: banda média, saturação leve.
    const shaper = ctx.createWaveShaper()
    shaper.curve = softClip(2.2)
    const horn = ctx.createBiquadFilter()
    horn.type = 'bandpass'
    horn.frequency.value = 1400
    horn.Q.value = 0.55
    const top = ctx.createBiquadFilter()
    top.type = 'lowpass'
    top.frequency.value = 6000
    const speaker = ctx.createGain()
    speaker.gain.value = 0.9
    shaper.connect(horn).connect(top).connect(speaker).connect(this.bus)

    // Tom: dois osciladores (quadrada + dente de serra levemente desafinada) modulados por um LFO.
    this.toneGain = ctx.createGain()
    this.toneGain.gain.value = 0
    this.toneGain.connect(shaper)
    this.osc = ctx.createOscillator()
    this.osc.type = 'square'
    this.osc2 = ctx.createOscillator()
    this.osc2.type = 'sawtooth'
    this.osc2.detune.value = 7
    const mix2 = ctx.createGain()
    mix2.gain.value = 0.45
    this.osc.connect(this.toneGain)
    this.osc2.connect(mix2).connect(this.toneGain)
    this.lfo = ctx.createOscillator()
    this.depth = ctx.createGain()
    this.depth.gain.value = 0
    this.lfo.connect(this.depth)
    this.depth.connect(this.osc.frequency)
    this.depth.connect(this.osc2.frequency)
    this.osc.frequency.value = 1000
    this.osc2.frequency.value = 1000

    // Manual / Peak: oscilador próprio, frequência controlada pelo rotor.
    this.manualGain = ctx.createGain()
    this.manualGain.gain.value = 0
    this.manualOsc = ctx.createOscillator()
    this.manualOsc.type = 'square'
    this.manualOsc.frequency.value = 0
    this.manualOsc.connect(this.manualGain).connect(shaper)

    // Air Horn: acorde grave de cornetas (dentes de serra desafinados) + ruído de ar.
    this.hornGain = ctx.createGain()
    this.hornGain.gain.value = 0
    const hornLp = ctx.createBiquadFilter()
    hornLp.type = 'lowpass'
    hornLp.frequency.value = 1800
    hornLp.Q.value = 1.2
    const hornShape = ctx.createWaveShaper()
    hornShape.curve = softClip(4)
    this.hornGain.connect(hornShape).connect(hornLp).connect(this.bus)
    for (const [f, d] of [[146, -8], [185, 6], [233, -4], [292, 9]] as const) {
      const o = ctx.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = f
      o.detune.value = d
      const g = ctx.createGain()
      g.gain.value = 0.32
      o.connect(g).connect(this.hornGain)
      o.start()
    }
    const noise = ctx.createBufferSource()
    noise.buffer = noiseBuffer(ctx)
    noise.loop = true
    const nf = ctx.createBiquadFilter()
    nf.type = 'bandpass'
    nf.frequency.value = 900
    nf.Q.value = 0.8
    const ng = ctx.createGain()
    ng.gain.value = 0.12
    noise.connect(nf).connect(ng).connect(this.hornGain)
    noise.start()

    const now = ctx.currentTime
    this.osc.start(now)
    this.osc2.start(now)
    this.lfo.start(now)
    this.lfoStart = now
    this.manualOsc.start(now)
  }

  private now() { return this.ctx?.currentTime ?? 0 }

  /** Volume final de cada voz conforme o estado (Air Horn interrompe o tom; PTT corta a sirene). */
  private applyGains(tc = 0.015) {
    if (!this.ctx) return
    const t = this.now()
    const ptt = this.talk
    const hornCuts = this.horn && this.hornMode === 'interrupt'
    const toneOn = this.tone !== 'off' && !this.peak && !this.manualOverride() && !hornCuts && !ptt
    this.toneGain.gain.setTargetAtTime(toneOn ? 0.5 : 0, t, tc)
    const manualOn = (this.peak || this.manualOverride() || (this.tone === 'off' && this.rotor > 40)) && !hornCuts && !ptt
    this.manualGain.gain.setTargetAtTime(manualOn ? 0.5 : 0, t, tc)
    this.hornGain.gain.setTargetAtTime(this.horn && !ptt ? 0.42 : 0, t, this.horn ? 0.01 : 0.04)
    this.mute.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.008)
    this.master.gain.setTargetAtTime(this.volume * this.volume, t, 0.03)
  }

  /** Manual pressionado durante um tom assume o lugar do tom (rotor), como nos controladores reais. */
  private manualOverride() { return this.manualDown }

  setTone(tone: Tone) {
    this.tone = tone
    if (!this.ctx || tone === 'off') { this.applyGains(0.03); return }
    const p = TONES[tone]
    const t = this.now()
    const center = ((p.low + p.high) / 2) * this.pitch
    const depth = ((p.high - p.low) / 2) * this.pitch
    // Troca de tom sem estalo: o centro e a profundidade deslizam; o LFO troca de forma e ritmo.
    this.lfo.type = p.shape
    this.lfo.frequency.setTargetAtTime(p.hz * this.speed, t, 0.02)
    this.osc.frequency.setTargetAtTime(center, t, 0.03)
    this.osc2.frequency.setTargetAtTime(center, t, 0.03)
    this.depth.gain.setTargetAtTime(depth, t, 0.03)
    this.lfoStart = t
    this.applyGains(0.02)
  }

  setVolume(v: number) { this.volume = Math.min(1, Math.max(0, v)); this.applyGains() }
  setMuted(m: boolean) { this.muted = m; this.applyGains() }
  setPitch(p: number) { this.pitch = Math.min(1.4, Math.max(0.6, p)); this.setTone(this.tone) }
  setSpeed(s: number) { this.speed = Math.min(2.5, Math.max(0.4, s)); this.setTone(this.tone) }
  setHornMode(m: HornMode) { this.hornMode = m; this.applyGains() }

  /** Air Horn: enquanto pressionado. */
  setHorn(on: boolean) { this.horn = on; this.applyGains(0.008) }

  /** Manual Peak / Hold: sobe ao máximo e segura até soltar; ao soltar, o rotor desce sozinho. */
  setPeak(on: boolean) { this.peak = on; this.applyGains(0.01) }

  /** Manual: enquanto pressionado o rotor acelera; ao soltar, desacelera devagar. */
  setManual(on: boolean) { this.manualDown = on; this.applyGains(0.01) }

  /** Siren Brake: freia o rotor (desce rápido) e desliga o tom contínuo. */
  brake() { this.braking = true; this.setTone('off') }
  private braking = false

  private tickRotor() {
    if (!this.ctx) return
    const t = performance.now() / 1000
    const dt = this.lastTick ? Math.min(0.1, t - this.lastTick) : 0.02
    this.lastTick = t
    const top = MANUAL.high * this.pitch
    const rising = this.manualDown || this.peak
    if (rising) { this.braking = false; this.rotor += (top - this.rotor) * (1 - Math.exp(-dt / (this.peak ? 0.25 : MANUAL.up))) }
    else this.rotor *= Math.exp(-dt / (this.braking ? MANUAL.brake : MANUAL.down))
    if (this.rotor < 5) { this.rotor = 0; this.braking = false }
    this.manualOsc.frequency.setTargetAtTime(this.rotor, this.ctx.currentTime, 0.02)
    this.applyGains(0.02)
  }

  /** Fase 0–1 do ciclo do tom atual (para o giroflex acompanhar o ritmo). Sem tom: fase do rotor. */
  phase(): { phase: number; rate: number } {
    if (!this.ctx) return { phase: 0, rate: 0 }
    if (this.tone === 'off') return { phase: 0, rate: 0 }
    const rate = TONES[this.tone].hz * this.speed
    const t = this.ctx.currentTime - this.lfoStart
    return { phase: (t * rate) % 1, rate }
  }

  /** Frequência instantânea aproximada (para o display do painel). */
  frequency(): number {
    if (!this.ctx) return 0
    if (this.manualDown || this.peak || (this.tone === 'off' && this.rotor > 40)) return this.rotor
    if (this.tone === 'off') return 0
    const p = TONES[this.tone]
    const { phase } = this.phase()
    const center = ((p.low + p.high) / 2) * this.pitch
    const depth = ((p.high - p.low) / 2) * this.pitch
    const v = p.shape === 'square' ? (phase < 0.5 ? 1 : -1) : phase < 0.25 ? phase * 4 : phase < 0.75 ? 2 - phase * 4 : phase * 4 - 4
    return center + depth * v
  }

  /**
   * PA / microfone: abre o microfone na primeira vez (pede permissão); enquanto `on`, a voz sai com
   * filtro de megafone e a sirene fica cortada (como no equipamento).
   */
  async setTalk(on: boolean) {
    this.talk = on
    if (on && this.ctx && !this.micNodes) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      const src = this.ctx.createMediaStreamSource(stream)
      const hp = this.ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 350
      const lp = this.ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 3400
      const shaper = this.ctx.createWaveShaper()
      shaper.curve = softClip(3)
      const gain = this.ctx.createGain()
      gain.gain.value = 0
      src.connect(hp).connect(lp).connect(shaper).connect(gain).connect(this.bus)
      this.micNodes = { stream, src, gain }
    }
    if (this.micNodes && this.ctx) this.micNodes.gain.gain.setTargetAtTime(on ? 1.6 : 0, this.now(), 0.01)
    this.applyGains(0.008)
  }

  /** Clique curto de confirmação dos botões (resposta sonora do painel). */
  click(kind: 'on' | 'off' | 'tap' = 'tap') {
    if (!this.ctx || this.ctx.state !== 'running') return
    const t = this.now()
    const o = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    o.type = 'square'
    o.frequency.value = kind === 'on' ? 2400 : kind === 'off' ? 900 : 1800
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.003)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + 0.04)
  }
}

function softClip(k: number): Float32Array<ArrayBuffer> {
  const n = 1024
  const c = new Float32Array(new ArrayBuffer(n * 4))
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k) }
  return c
}

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return b
}

/**
 * Giroflex do painel e do 3D a partir do ritmo do tom: grupo A aceso na 1ª metade do ciclo, B na 2ª.
 * Sem tom (só luzes), pisca em 2 Hz. Tons muito rápidos (Piercer) piscam no ritmo dividido para ficar visível.
 */
export function flashState(phase: number, rate: number, t: number): { a: boolean; b: boolean } {
  if (rate <= 0) { const p = (t * 2) % 1; return { a: p < 0.5, b: p >= 0.5 } }
  const visible = rate > 6 ? ((t * rate) / 2) % 1 : phase
  return { a: visible < 0.5, b: visible >= 0.5 }
}
