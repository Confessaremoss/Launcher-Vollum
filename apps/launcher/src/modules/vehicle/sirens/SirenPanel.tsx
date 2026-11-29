// Painel do controlador de sirene (simulador no Launcher): Power, Mute/Stand-by, tons latch (Wail, Yelp,
// Piercer, Hi-Lo), botões momentâneos (Air Horn, Manual, Manual Peak/Hold, Siren Brake, PTT), PA, Aux 1–3,
// volume/pitch/velocidade e barra giroflex sincronizada com o ritmo do tom.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { errorMessage } from '../../../messages'
import { SirenEngine, TONES, flashState, type HornMode, type Tone } from './audio'

export type PanelLights = { active: boolean; a: boolean; b: boolean; strobe: boolean; takedown: boolean; advisor: number }

const TONE_KEYS: Array<[Exclude<Tone, 'off'>, string]> = [['wail', 'Q'], ['yelp', 'W'], ['piercer', 'E'], ['hilo', 'R']]
const AUX: Array<[string, string, string]> = [['Aux 1', 'Strobe', '1'], ['Aux 2', 'Takedown', '2'], ['Aux 3', 'Advisor', '3']]

function Led({ on, color = '#800020', blink = false }: { on: boolean; color?: string; blink?: boolean }) {
  return <span aria-hidden="true" className={`inline-block h-2 w-2 shrink-0 rounded-[2px] border border-black ${blink && on ? 'animate-pulse' : ''}`} style={{ background: on ? color : '#161616', boxShadow: 'none' }} />
}

/** Botão do painel: latch (aceso enquanto ativo) ou momentâneo (só enquanto pressionado). */
function Key({ label, sub, active, disabled, onPress, onRelease, onClick, title, wide = false, led }: {
  label: string; sub?: string; active: boolean; disabled?: boolean; title: string; wide?: boolean; led?: ReactNode
  onPress?: () => void; onRelease?: () => void; onClick?: () => void
}) {
  const held = useRef(false)
  const up = () => { if (held.current) { held.current = false; onRelease?.() } }
  return (
    <button type="button" disabled={disabled} title={title} aria-pressed={active}
      onClick={onClick}
      onPointerDown={(e) => { if (!onPress || disabled || e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); held.current = true; onPress() }}
      onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
      className={`flex h-12 select-none flex-col items-center justify-center gap-0.5 rounded-[2px] border font-mono text-[11px] uppercase tracking-[0.08em] transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${wide ? 'col-span-2' : ''} ${active ? 'border-sand bg-wine text-sand' : 'border-sand/20 bg-ink-800 text-sand/75 hover:border-sand/[0.38] active:bg-wine/[0.38]'}`}>
      <span className="flex items-center gap-1.5">{led}{label}</span>
      {sub ? <span className="text-[9px] tracking-[0.12em] text-sand/55">{sub}</span> : null}
    </button>
  )
}

function Slider({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt: (v: number) => string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55"><span>{label}</span><span className="tabular-nums text-sand">{fmt(value)}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="vl-range" aria-label={label}
        style={{ '--p': `${((value - min) / (max - min)) * 100}%` } as unknown as CSSProperties} />
    </label>
  )
}

export function SirenPanel({ colorA, colorB, onLights }: { colorA: string; colorB: string; onLights: (l: PanelLights) => void }) {
  const engine = useRef<SirenEngine | null>(null)
  const [power, setPower] = useState(false)
  const [tone, setTone] = useState<Tone>('off')
  const [muted, setMuted] = useState(false)
  const [lights, setLights] = useState(true)
  const [pa, setPa] = useState(false)
  const [talk, setTalk] = useState(false)
  const [horn, setHorn] = useState(false)
  const [manual, setManual] = useState(false)
  const [peak, setPeak] = useState(false)
  const [hornMode, setHornMode] = useState<HornMode>('interrupt')
  const [aux, setAux] = useState<[boolean, boolean, boolean]>([false, false, false])
  const [volume, setVolume] = useState(0.7)
  const [pitch, setPitch] = useState(1)
  const [speed, setSpeed] = useState(1)
  const [hz, setHz] = useState(0)
  const [bar, setBar] = useState<PanelLights>({ active: false, a: false, b: false, strobe: false, takedown: false, advisor: -1 })
  const [err, setErr] = useState<string | null>(null)
  const state = useRef({ power, lights, aux, pa })
  state.current = { power, lights, aux, pa }
  const lightsCb = useRef(onLights)
  lightsCb.current = onLights

  useEffect(() => {
    engine.current = new SirenEngine()
    return () => { void engine.current?.dispose(); lightsCb.current({ active: false, a: false, b: false, strobe: false, takedown: false, advisor: -1 }) }
  }, [])

  // Giroflex: um quadro por frame, no ritmo do tom (ou 2 Hz só com luzes). Aux 1 strobe branco,
  // Aux 2 takedown fixo, Aux 3 traffic advisor (varredura âmbar).
  useEffect(() => {
    let raf = 0
    const t0 = performance.now()
    const loop = () => {
      const e = engine.current
      const s = state.current
      const t = (performance.now() - t0) / 1000
      const on = s.power && (s.lights || s.aux.some(Boolean))
      const { phase, rate } = e?.phase() ?? { phase: 0, rate: 0 }
      const f = flashState(phase, rate, t)
      const l: PanelLights = {
        active: on,
        a: on && s.lights && f.a,
        b: on && s.lights && f.b,
        strobe: on && s.aux[0] && (t * 12) % 1 < 0.35 && Math.floor(t * 3) % 2 === 0,
        takedown: on && s.aux[1],
        advisor: on && s.aux[2] ? Math.floor(t * 8) % 8 : -1,
      }
      setBar((p) => (p.a === l.a && p.b === l.b && p.strobe === l.strobe && p.takedown === l.takedown && p.advisor === l.advisor && p.active === l.active ? p : l))
      lightsCb.current(l)
      setHz(s.power ? Math.round((e?.frequency() ?? 0) / 10) * 10 : 0)
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(raf)
  }, [])

  const run = (f: (e: SirenEngine) => void | Promise<void>) => {
    const e = engine.current
    if (!e || !power) return
    Promise.resolve(f(e)).catch((x) => setErr(errorMessage(x)))
  }

  const togglePower = async () => {
    const e = engine.current
    if (!e) return
    setErr(null)
    try {
      if (power) {
        e.click('off')
        await e.powerOff()
        setPower(false); setTone('off'); setHorn(false); setManual(false); setPeak(false); setTalk(false)
      } else {
        await e.powerOn()
        e.setVolume(volume); e.setPitch(pitch); e.setSpeed(speed); e.setMuted(muted); e.setHornMode(hornMode)
        setPower(true)
        e.click('on')
      }
    } catch (x) { setErr(errorMessage(x)) }
  }
  const pickTone = (t: Tone) => run((e) => { e.click(); const next = tone === t ? 'off' : t; e.setTone(next); setTone(next) })
  const momentary = (set: (v: boolean) => void, apply: (e: SirenEngine, v: boolean) => void | Promise<void>) => ({
    onPress: () => { set(true); run((e) => apply(e, true)) },
    onRelease: () => { set(false); run((e) => apply(e, false)) },
  })
  const hornKeys = momentary(setHorn, (e, v) => e.setHorn(v))
  const manualKeys = momentary(setManual, (e, v) => e.setManual(v))
  const peakKeys = momentary(setPeak, (e, v) => e.setPeak(v))
  const talkKeys = momentary(setTalk, async (e, v) => {
    try { await e.setTalk(v) } catch (x) {
      setTalk(false)
      await e.setTalk(false).catch(() => {})
      throw new Error(`Microfone indisponível (${(x as Error).name || 'erro'}): libere o microfone para o VELLUM nas configurações do Windows.`)
    }
  })

  // Atalhos (com o painel ligado e fora de campos de texto): Q/W/E/R tons, X desliga o tom, H Air Horn,
  // M Manual, K Peak, B Brake, N Mute, 1/2/3 Aux, Espaço = PTT (com PA ligado).
  const keys = useRef({ pickTone, hornKeys, manualKeys, peakKeys, talkKeys, power, pa, muted })
  keys.current = { pickTone, hornKeys, manualKeys, peakKeys, talkKeys, power, pa, muted }
  useEffect(() => {
    const holds: Record<string, 'horn' | 'manual' | 'peak' | 'talk'> = { h: 'horn', m: 'manual', k: 'peak', ' ': 'talk' }
    const down = (ev: KeyboardEvent) => {
      const k = keys.current
      if (!k.power || ev.ctrlKey || ev.altKey || ev.metaKey || (ev.target as HTMLElement)?.matches?.('input,textarea,select,[contenteditable]')) return
      const key = ev.key.toLowerCase()
      const hold = holds[key]
      if (hold) {
        if (hold === 'talk' && !k.pa) return
        ev.preventDefault()
        if (!ev.repeat) ({ horn: k.hornKeys, manual: k.manualKeys, peak: k.peakKeys, talk: k.talkKeys })[hold].onPress()
        return
      }
      if (ev.repeat) return
      const t = TONE_KEYS.find(([, kk]) => kk.toLowerCase() === key)
      if (t) k.pickTone(t[0])
      else if (key === 'x') k.pickTone('off')
      else if (key === 'b') { engine.current?.brake(); setTone('off') }
      else if (key === 'n') { engine.current?.setMuted(!k.muted); setMuted(!k.muted) }
      else if (key === '1' || key === '2' || key === '3') { const i = Number(key) - 1; setAux((a) => a.map((v, j) => (j === i ? !v : v)) as [boolean, boolean, boolean]) }
    }
    const up = (ev: KeyboardEvent) => {
      const hold = holds[ev.key.toLowerCase()]
      if (!hold) return
      const k = keys.current
      ;({ horn: k.hornKeys, manual: k.manualKeys, peak: k.peakKeys, talk: k.talkKeys })[hold].onRelease()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [])

  const seg = (i: number) => {
    // 8 segmentos: 0–3 grupo A, 4–7 grupo B; takedown acende os 2 do meio em branco; strobe pisca tudo em branco.
    if (bar.strobe) return '#ffffff'
    if (bar.takedown && (i === 3 || i === 4)) return '#ffffff'
    if (i < 4 ? bar.a : bar.b) return i < 4 ? colorA : colorB
    return '#161616'
  }

  return (
    <section className="flex flex-col gap-3 border-t border-sand/10 bg-ink-900 p-3 text-xs" aria-label="Controlador de sirene">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Controlador de sirene · simulador</p>
        <span className="text-[11px] text-sand/35">Som sintetizado só para testar no Launcher. No FiveM o som vem do banco escolhido em "Som da sirene".</span>
      </div>

      {/* Barra giroflex + advisor */}
      <div className="flex flex-col gap-1">
        <div className="grid grid-cols-8 gap-1" aria-label="Giroflex">
          {Array.from({ length: 8 }, (_, i) => <span key={i} className="h-3 rounded-[2px] border border-black" style={{ background: seg(i) }} />)}
        </div>
        <div className="grid grid-cols-8 gap-1" aria-label="Traffic advisor">
          {Array.from({ length: 8 }, (_, i) => <span key={i} className="h-1.5 rounded-[2px]" style={{ background: bar.advisor === i || bar.advisor === i - 1 ? '#ffa000' : '#161616' }} />)}
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3">
        <div className="grid grid-cols-4 gap-1">
          <Key label="Power" active={power} title="Liga/desliga o painel" led={<Led on={power} color="#ECD3B5" />} onClick={() => void togglePower()} />
          <Key label="Mute" sub="Stand-by" active={muted} disabled={!power} title="Corta o som na hora sem desligar (N)" led={<Led on={muted} color="#ffa000" blink />}
            onClick={() => run((e) => { e.click(); e.setMuted(!muted); setMuted(!muted) })} />
          <Key label="Luzes" sub="Giroflex" active={lights} disabled={!power} title="Liga/desliga o giroflex" onClick={() => run((e) => { e.click(); setLights(!lights) })} />
          <Key label="PA" sub="Microfone" active={pa} disabled={!power} title="Modo PA: libera o Push-to-Talk"
            onClick={() => run((e) => { e.click(); if (pa && talk) { setTalk(false); void e.setTalk(false) } setPa(!pa) })} />
          {TONE_KEYS.map(([t, k]) => (
            <Key key={t} label={TONES[t].label} sub={k} active={power && tone === t} disabled={!power} title={`${TONES[t].hint} (${k})`} led={<Led on={power && tone === t} />} onClick={() => pickTone(t)} />
          ))}
          <Key label="Air Horn" sub="segure · H" active={horn} disabled={!power} title="Buzina a ar enquanto pressionado" {...hornKeys} wide />
          <Key label="Manual" sub="segure · M" active={manual} disabled={!power} title="Sobe o tom enquanto pressionado; ao soltar desce devagar" {...manualKeys} />
          <Key label="Peak" sub="Hold · K" active={peak} disabled={!power} title="Sobe ao máximo e segura até soltar" {...peakKeys} />
          <Key label="Brake" sub="B" active={false} disabled={!power} title="Siren Brake: freia o tom e desliga" onClick={() => run((e) => { e.click(); e.brake(); setTone('off') })} />
          <Key label="Off" sub="X" active={power && tone === 'off'} disabled={!power} title="Desliga o tom contínuo" onClick={() => pickTone('off')} />
          <Key label="PTT" sub="segure · Espaço" active={talk} disabled={!power || !pa} title="Fala no alto-falante enquanto pressionado (corta a sirene)" {...talkKeys} wide />
          {AUX.map(([l, s, k], i) => (
            <Key key={l} label={l} sub={`${s} · ${k}`} active={power && aux[i]!} disabled={!power} title={`${s} (${k})`} led={<Led on={power && aux[i]!} color={i === 2 ? '#ffa000' : '#ffffff'} />}
              onClick={() => run((e) => { e.click(); setAux((a) => a.map((v, j) => (j === i ? !v : v)) as [boolean, boolean, boolean]) })} />
          ))}
          <Key label={hornMode === 'interrupt' ? 'Horn corta' : 'Horn soma'} sub="modo" active={false} disabled={!power} title="Air Horn interrompe o tom (padrão) ou toca por cima"
            onClick={() => run((e) => { e.click(); const m = hornMode === 'interrupt' ? 'overlay' : 'interrupt'; e.setHornMode(m); setHornMode(m) })} />
        </div>

        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-px border border-sand/10 bg-sand/10 font-mono tabular-nums">
            <div className="bg-ink-800 px-2 py-1.5"><p className="text-[10px] uppercase tracking-[0.16em] text-sand/55">Tom</p><p className="text-sm text-sand">{!power ? '—' : manual ? 'MANUAL' : peak ? 'PEAK' : tone === 'off' ? 'OFF' : TONES[tone].label.toUpperCase()}</p></div>
            <div className="bg-ink-800 px-2 py-1.5"><p className="text-[10px] uppercase tracking-[0.16em] text-sand/55">Freq.</p><p className="text-sm text-sand">{power ? `${hz} Hz` : '—'}</p></div>
            <div className="bg-ink-800 px-2 py-1.5"><p className="text-[10px] uppercase tracking-[0.16em] text-sand/55">Estado</p><p className="text-sm text-sand">{!power ? 'DESL.' : muted ? 'STAND-BY' : talk ? 'PA' : horn ? 'HORN' : 'ATIVO'}</p></div>
          </div>
          <Slider label="Volume master" value={volume} min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => { setVolume(v); engine.current?.setVolume(v) }} />
          <Slider label="Pitch" value={pitch} min={0.6} max={1.4} step={0.01} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => { setPitch(v); engine.current?.setPitch(v) }} />
          <Slider label="Velocidade da modulação" value={speed} min={0.4} max={2.5} step={0.01} fmt={(v) => `${v.toFixed(2)}×`} onChange={(v) => { setSpeed(v); engine.current?.setSpeed(v) }} />
          {err ? <p className="border-l-2 border-wine bg-wine/[0.18] px-2 py-1.5 text-sand/75">{err}</p> : null}
          <p className="text-[11px] leading-snug text-sand/35">Atalhos com o painel ligado: Q Wail · W Yelp · E Piercer · R Hi-Lo · X Off · H Air Horn · M Manual · K Peak · B Brake · N Mute · 1/2/3 Aux · Espaço PTT (com PA).</p>
        </div>
      </div>
    </section>
  )
}
