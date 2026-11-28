// Carros › Handling: editor do handling.meta com telemetria analítica (sem pista 3D).
// Tudo recalcula na hora ao arrastar; exportação passa pelo controle de tokens/marca do plano.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { zip } from '../../animator/export/zip'
import { api } from '../../api'
import { btn, segGroup, segItem } from '../../app/buttons'
import { Icon } from '../../app/icons'
import { CostTag, useTokens } from '../../app/plan'
import { errorMessage } from '../../messages'
import { Handling, template } from '../vehicle/handling'
import { vehicleStore } from '../vehicle/store'
import { CLASSES, FIELDS, TABS, upgraded, type ClassId, type Field, type Tab } from './fields'
import { at, drag, fmtLap, gearTop, LAP_METERS, redlineKmh, summarize, wheelForce, type Params, type Run, type Summary } from './model'

type Source = ClassId | 'vehicle' | 'file'
const ALL_KEYS = Object.values(FIELDS).flat()
const cls = (id: ClassId) => CLASSES.find((c) => c.id === id)!
const card = 'rounded-[2px] border border-sand/10 bg-ink-900'
const label = 'font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55'

function xmlFromParams(name: string, p: Params): string {
  const h = new Handling(template(name), name)
  for (const f of ALL_KEYS) if (p[f.key] !== undefined) h.set(f.key, p[f.key]!, f.int)
  return h.xml()
}

function paramsOf(h: Handling, fallback: Params): Params {
  const out: Params = { ...fallback }
  for (const f of ALL_KEYS) { const v = h.get(f.key); if (v !== null && Number.isFinite(v)) out[f.key] = v }
  return out
}

export function HandlingLab() {
  const vehicle = useSyncExternalStore(vehicleStore.subscribe, vehicleStore.get)
  const vHandling = useSyncExternalStore(vehicleStore.subscribe, vehicleStore.handling)
  const tokens = useTokens()
  const [source, setSource] = useState<Source>(vHandling ? 'vehicle' : 'sport')
  const [ref, setRef] = useState<ClassId>('sport')
  const [xml, setXml] = useState(() => vHandling?.xml ?? xmlFromParams('VELLUM_SPORT', cls('sport').base))
  const [name, setName] = useState(() => vHandling?.name ?? 'VELLUM_SPORT')
  const [original, setOriginal] = useState(xml)
  const [tab, setTab] = useState<Tab>('engine')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [upgradedOn, setUpgradedOn] = useState(false)
  const beforeUpgrade = useRef<string | null>(null)

  const handling = useMemo(() => { try { return new Handling(xml, name) } catch { return null } }, [xml, name])
  const params = useMemo(() => (handling ? paramsOf(handling, cls(ref).base) : cls(ref).base), [handling, ref])
  const sim = useMemo(() => summarize(params), [params])
  const refSim = useMemo(() => summarize(cls(ref).base), [ref])

  // Edições também valem para o pacote do Vehicle Editor quando o carro aberto é a fonte.
  useEffect(() => {
    if (source === 'vehicle' && vHandling && vHandling.xml !== xml) vehicleStore.setHandling({ ...vHandling, xml })
  }, [xml]) // eslint-disable-line react-hooks/exhaustive-deps

  const load = (nextXml: string, nextName: string, from: Source) => {
    setXml(nextXml); setOriginal(nextXml); setName(nextName); setSource(from); setUpgradedOn(false); beforeUpgrade.current = null
  }
  const pickSource = (s: Source) => {
    if (s === 'vehicle' && vHandling) load(vHandling.xml, vHandling.name, 'vehicle')
    else if (s !== 'vehicle' && s !== 'file') { setRef(s); load(xmlFromParams(`VELLUM_${s.toUpperCase()}`, cls(s).base), `VELLUM_${s.toUpperCase()}`, s) }
  }
  const setValue = (f: Field, v: number) => {
    if (!handling) return
    handling.set(f.key, v, f.int)
    setXml(handling.xml())
  }
  const applyParams = (p: Params) => {
    if (!handling) return
    for (const f of ALL_KEYS) if (p[f.key] !== undefined) handling.set(f.key, p[f.key]!, f.int)
    setXml(handling.xml())
  }
  const upload = async (file: File | undefined) => {
    if (!file) return
    try {
      const text = await file.text()
      const h = new Handling(text, '')
      load(text, h.name || file.name.replace(/\.[^.]+$/, ''), 'file')
      setMsg(`${file.name}: ${h.name || 'CHandlingData'} carregado.`)
    } catch (e) { setMsg(e instanceof Error ? e.message : 'handling.meta inválido.') }
  }

  const free = !!tokens && !tokens.unlimited
  const itemXml = () => (handling ? `${free ? '<!-- Created with VELLUM Free -->\n' : ''}${handling.itemXml()}` : '')
  const download = async () => {
    if (!handling) return
    setBusy(true)
    setMsg(null)
    const root = `${name.toLowerCase().replace(/[^a-z0-9_]/g, '_') || 'vellum'}_handling`
    try {
      const pack = zip([
        { path: `${root}/data/handling.meta`, data: handling.xml() },
        { path: `${root}/fxmanifest.lua`, data: `-- Gerado pelo VELLUM (handling)\nfx_version 'cerulean'\ngame 'gta5'\n\nfiles {\n  'data/handling.meta',\n}\n\ndata_file 'HANDLING_FILE' 'data/handling.meta'\n` },
      ])
      setMsg(`Resource salvo em ${await api.saveExport(`${root}.zip`, pack, 'handling')}`)
    } catch (e) { setMsg(errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <div className="flex h-full min-w-0 flex-col bg-ink">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <Icon name="gauge" className="h-4 w-4 text-sand/75" />
        <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-sand">Handling Lab</span>
        <span className="min-w-0 truncate font-mono text-[10px] uppercase tracking-[0.16em] text-sand/35">edições aplicam na hora</span>
        <span className="ml-auto truncate font-mono text-[11px] tabular-nums text-sand/55" title={name}>{name}</span>
      </header>
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      <div className="flex min-h-0 flex-1">
        {/* Coluna esquerda: fonte, presets e parâmetros */}
        <aside className="flex w-[clamp(300px,24vw,380px)] shrink-0 flex-col border-r border-sand/10 bg-ink-900 text-xs">
          <div className="flex flex-col gap-2 border-b border-sand/10 p-3">
            <div className="flex items-center justify-between"><span className="text-sand">Veículo base</span><span className={label}>{source === 'vehicle' ? 'ABERTO' : source === 'file' ? 'ARQUIVO' : cls(source).label}</span></div>
            <select value={source} onChange={(e) => pickSource(e.target.value as Source)} aria-label="Veículo base"
              className="h-7 rounded-[2px] border border-sand/20 bg-ink-800 px-2 text-sand outline-none focus:border-sand">
              {vHandling ? <option value="vehicle">Veículo aberto · {vehicle?.name ?? vHandling.name}</option> : null}
              {source === 'file' ? <option value="file">Arquivo · {name}</option> : null}
              {CLASSES.map((c) => <option key={c.id} value={c.id}>{c.label} (base de série)</option>)}
            </select>
            <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void upload(e.dataTransfer.files[0]) }}
              className="flex cursor-pointer items-center gap-2 rounded-[2px] border border-dashed border-sand/20 px-3 py-2.5 text-sand/55 hover:border-sand/[0.38]">
              <Icon name="upload" className="h-4 w-4 shrink-0" />
              <span>Solte seu <span className="font-mono text-sand/75">handling.meta</span> aqui ou clique para enviar</span>
              <input type="file" accept=".meta,.xml" className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <div className="flex items-center gap-1.5">
              <button type="button" className={btn(upgradedOn ? 'secondary' : 'active')} onClick={() => { if (beforeUpgrade.current) setXml(beforeUpgrade.current); beforeUpgrade.current = null; setUpgradedOn(false) }}>Stock</button>
              <button type="button" className={btn(upgradedOn ? 'active' : 'secondary')} disabled={upgradedOn} onClick={() => { beforeUpgrade.current = xml; applyParams(upgraded(params)); setUpgradedOn(true) }} title="Aproximação: motor +20%, turbo +10%, transmissão e freios">Fully upgraded</button>
              <button type="button" className={`${btn('ghost')} ml-auto`} disabled={xml === original} onClick={() => { setXml(original); beforeUpgrade.current = null; setUpgradedOn(false) }}>Reset</button>
            </div>
            <label className="flex items-center gap-2 text-sand/55">Referência
              <select value={ref} onChange={(e) => setRef(e.target.value as ClassId)} className="h-7 flex-1 rounded-[2px] border border-sand/20 bg-ink-800 px-2 text-sand outline-none">
                {CLASSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-1 border-b border-sand/10 p-3">
            <div className={segGroup} role="tablist">
              {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={segItem(tab === k)}>{l}</button>)}
            </div>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {FIELDS[tab].map((f) => <ParamRow key={f.key} f={f} value={params[f.key] ?? f.min} range={cls(ref).range[f.key]} refLabel={cls(ref).label} onChange={(v) => setValue(f, v)} />)}
            {tab === 'suspension' || tab === 'brakes' ? <li className="px-3 py-2 text-[11px] text-sand/35">{tab === 'brakes' ? `Frenagem 100–0 km/h estimada: ${sim.brake100.toFixed(1)} m.` : 'Suspensão não entra na reta nem na volta deste modelo; confira no servidor.'}</li> : null}
          </ul>
          <div className="flex flex-col gap-1.5 border-t border-sand/10 p-3">
            <button type="button" className={`${btn('primary', 'lg')} w-full`} disabled={!handling || busy} onClick={() => void download()}>
              <Icon name="download" className="h-3.5 w-3.5" />{busy ? 'Gerando…' : 'Download resource (.zip)'}<CostTag action="handling" />
            </button>
            <button type="button" className={`${btn('secondary', 'lg')} w-full`} disabled={!handling}
              onClick={() => void navigator.clipboard.writeText(itemXml()).then(() => setMsg('Item CHandlingData copiado.')).catch(() => setMsg('Não foi possível copiar.'))}>Copy handling.meta</button>
            {free ? <p className="text-center font-mono text-[10px] text-sand/35">FREE: o resource leva o cabeçalho “Created with VELLUM Free”</p> : null}
          </div>
        </aside>

        {/* Painel principal */}
        <main className="min-w-0 flex-1 overflow-y-auto p-3">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Metric title="Top speed" value={sim.top.kmh.toFixed(0)} unit="km/h" sub={`em ${sim.top.gear}ª · ${sim.top.limitedBy === 'drag' ? 'limitado pelo arrasto' : 'no corte'}`} />
            <Metric title="0–100 km/h" value={sim.run.t100 !== null ? sim.run.t100.toFixed(2) : '—'} unit="s" sub={`${sim.run.shiftsBefore100} troca(s) antes dos 100`} />
            <Metric title="Quarter mile" value={sim.run.quarter ? sim.run.quarter.t.toFixed(2) : '—'} unit="s" sub={sim.run.quarter ? `trap ${sim.run.quarter.trapKmh.toFixed(0)} km/h` : 'não completa'} />
            <Metric title="Lap estimate" value={fmtLap(sim.lap)} sub={`${cls(ref).label} de série ${fmtLap(refSim.lap)} · ${(LAP_METERS / 1000).toFixed(1)} km`} />
          </div>
          <div className="mt-3 grid gap-3 2xl:grid-cols-2">
            <FullThrottle sim={sim} />
            <ForceChart p={params} sim={sim} />
            <SpeedChart run={sim.run} refRun={refSim.run} refLabel={`${cls(ref).label} de série`} />
            <DragRace run={sim.run} />
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-sand/35">
            Modelo: força na roda = fInitialDriveForce × 8,8 × relação da marcha (1ª +60%); torque plano até 80% do giro e 55% no corte;
            corte da última marcha = fInitialDriveMaxFlatVel × 1,32 km/h; arrasto = fInitialDragCoeff × 0,0001 × v² + rolagem; aceleração limitada por fTractionCurveMax;
            troca sem força por 0,5 / fClutchChangeRateScaleUpShift s; volta em pista sintética de {(LAP_METERS / 1000).toFixed(1)} km. Massa, suspensão, inércia e turbo não entram.
            É uma estimativa: confira os valores finais no seu servidor FiveM.
          </p>
        </main>
      </div>
    </div>
  )
}

function ParamRow({ f, value, range, refLabel, onChange }: { f: Field; value: number; range?: [number, number]; refLabel: string; onChange: (v: number) => void }) {
  const pct = ((Math.min(f.max, Math.max(f.min, value)) - f.min) / (f.max - f.min)) * 100
  const digits = f.int ? 0 : f.step < 0.01 ? 3 : f.step < 1 ? 2 : 0
  return (
    <li className="flex flex-col gap-1 border-b border-sand/10 px-3 py-2.5">
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate font-medium text-sand">{f.label}</span>
        <input type="number" value={Number(value.toFixed(digits))} step={f.step} min={f.min} max={f.max} aria-label={f.label}
          onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(v) }}
          className="h-6 w-20 rounded-[2px] border border-transparent bg-transparent px-1 text-right font-mono tabular-nums text-sand outline-none hover:border-sand/20 focus:border-sand focus:bg-ink-800" />
      </div>
      <span className="font-mono text-[10px] text-sand/35">{f.key}{f.inModel ? '' : ' · fora da telemetria'}</span>
      <p className="text-[11px] leading-snug text-sand/55">{f.help}</p>
      <input type="range" min={f.min} max={f.max} step={f.step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="vl-range" style={{ '--p': `${pct}%` } as unknown as CSSProperties} aria-label={`${f.label} (slider)`} />
      <div className="flex justify-between font-mono text-[10px] tabular-nums text-sand/35"><span>{f.min}</span>{range ? <span>{refLabel}: {range[0]}–{range[1]}</span> : null}<span>{f.max}{f.unit ? ` ${f.unit}` : ''}</span></div>
    </li>
  )
}

function Metric({ title, value, unit, sub }: { title: string; value: string; unit?: string; sub: string }) {
  return (
    <div className={`${card} flex flex-col gap-1 p-3`}>
      <span className={label}>{title}</span>
      <span className="font-mono text-2xl font-semibold tabular-nums text-sand">{value}{unit ? <span className="ml-1 text-xs font-normal text-sand/55">{unit}</span> : null}</span>
      <span className="truncate font-mono text-[11px] tabular-nums text-sand/55">{sub}</span>
    </div>
  )
}

function Panel({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${card} flex min-w-0 flex-col gap-3 p-3`}>
      <div className="flex items-center gap-2"><span className="text-xs font-semibold text-sand">{title}</span><span className="ml-auto truncate font-mono text-[10px] tabular-nums text-sand/35">{right}</span></div>
      {children}
    </section>
  )
}

/** Animação em tempo simulado (velocidade × real). */
function usePlayback(duration: number, speed: number, deps: unknown[]) {
  const [t, setT] = useState(duration)
  const raf = useRef(0)
  const play = () => {
    cancelAnimationFrame(raf.current)
    const start = performance.now()
    const tick = (now: number) => {
      const s = ((now - start) / 1000) * speed
      setT(Math.min(duration, s))
      if (s < duration) raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }
  useEffect(() => { cancelAnimationFrame(raf.current); setT(duration) }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => cancelAnimationFrame(raf.current), [])
  return { t, play, playing: t < duration }
}

function Gauge({ value, max, text, unit, warnFrom }: { value: number; max: number; text: string; unit: string; warnFrom?: number }) {
  const a0 = Math.PI * 0.75, span = Math.PI * 1.5, r = 40
  const pt = (k: number, rr = r) => [50 + rr * Math.cos(a0 + span * k), 50 + rr * Math.sin(a0 + span * k)] as const
  const arc = (k0: number, k1: number) => { const [x0, y0] = pt(k0), [x1, y1] = pt(k1); return `M${x0} ${y0} A${r} ${r} 0 ${span * (k1 - k0) > Math.PI ? 1 : 0} 1 ${x1} ${y1}` }
  const k = Math.max(0, Math.min(1, value / max))
  return (
    <svg viewBox="0 0 100 92" className="h-28 w-28 shrink-0" aria-label={`${text} ${unit}`}>
      <path d={arc(0, 1)} fill="none" stroke="rgba(236,211,181,0.12)" strokeWidth="6" />
      {warnFrom !== undefined ? <path d={arc(warnFrom, 1)} fill="none" stroke="#800020" strokeWidth="6" /> : null}
      {k > 0.001 ? <path d={arc(0, k)} fill="none" stroke="#ECD3B5" strokeWidth="6" /> : null}
      <text x="50" y="52" textAnchor="middle" className="fill-sand font-mono" fontSize="18" fontWeight="600">{text}</text>
      <text x="50" y="66" textAnchor="middle" className="fill-sand/55 font-mono" fontSize="7">{unit}</text>
    </svg>
  )
}

function FullThrottle({ sim }: { sim: Summary }) {
  const run = sim.run
  const end = run.samples[run.samples.length - 1]!.t
  const pb = usePlayback(end, 2, [run])
  const s = at(run, pb.t)
  return (
    <Panel title="Full-throttle run" right={pb.playing ? `rodando · ${pb.t.toFixed(1)} s (2×)` : `fim, ${end.toFixed(1)} s`}>
      <div className="flex flex-wrap items-center gap-3">
        <Gauge value={s.v * 3.6} max={Math.max(100, Math.ceil(sim.top.kmh / 50) * 50)} text={(s.v * 3.6).toFixed(0)} unit="KM/H" />
        <Gauge value={s.rpm} max={1} text={`${Math.round(s.rpm * 100)}%`} unit="RPM %" warnFrom={0.85} />
        <div className="flex w-24 flex-col items-center gap-1 rounded-[2px] border border-sand/10 bg-ink-800 py-3">
          <span className={label}>Gear</span>
          <span className="font-mono text-3xl font-semibold tabular-nums text-sand">{s.gear}</span>
          <span className="font-mono text-[10px] tabular-nums text-sand/55">de {sim.gears}</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] tabular-nums text-sand/55">{sim.gears} marchas · {run.shifts.length} trocas · {run.t1000 !== null ? `${run.t1000.toFixed(1)} s até 1000 m` : 'não chega a 1000 m'}</span>
        <button type="button" className={btn()} onClick={pb.play}>Replay run</button>
      </div>
    </Panel>
  )
}

const W = 420, H = 180, PAD = { l: 30, r: 10, t: 10, b: 22 }
const sx = (v: number, max: number) => PAD.l + (v / max) * (W - PAD.l - PAD.r)
const sy = (v: number, max: number) => H - PAD.b - (v / max) * (H - PAD.t - PAD.b)
function Axes({ xMax, yMax, xUnit, yUnit, xTicks, yTicks }: { xMax: number; yMax: number; xUnit: string; yUnit: string; xTicks: number[]; yTicks: number[] }) {
  return (
    <g className="font-mono" fontSize="8">
      {yTicks.map((y) => <g key={`y${y}`}><line x1={PAD.l} x2={W - PAD.r} y1={sy(y, yMax)} y2={sy(y, yMax)} stroke="rgba(236,211,181,0.06)" /><text x={PAD.l - 4} y={sy(y, yMax) + 3} textAnchor="end" fill="rgba(236,211,181,0.35)">{y}</text></g>)}
      {xTicks.map((x) => <text key={`x${x}`} x={sx(x, xMax)} y={H - 8} textAnchor="middle" fill="rgba(236,211,181,0.35)">{x}</text>)}
      <text x={W - PAD.r} y={H - 8} textAnchor="end" fill="rgba(236,211,181,0.35)">{xUnit}</text>
      <text x={PAD.l} y={PAD.t - 2} fill="rgba(236,211,181,0.35)">{yUnit}</text>
    </g>
  )
}
const ticks = (max: number, n: number) => Array.from({ length: n + 1 }, (_, i) => Math.round((max / n) * i))
function Legend({ items }: { items: Array<[string, string, boolean?]> }) {
  return <div className="flex flex-wrap gap-4 font-mono text-[10px] text-sand/55">{items.map(([c, l, dash]) => <span key={l} className="flex items-center gap-1.5"><span className="inline-block h-0 w-4 border-t" style={{ borderColor: c, borderStyle: dash ? 'dashed' : 'solid' }} />{l}</span>)}</div>
}

function ForceChart({ p, sim }: { p: Params; sim: Summary }) {
  const xMax = Math.ceil((redlineKmh(p) * 1.05) / 50) * 50
  const first = wheelForce(p, 1, 0.5)
  const yMax = Math.max(4, Math.ceil(first + 1))
  const lines: string[] = []
  for (let g = 1; g <= sim.gears; g++) {
    const pts: string[] = []
    const top = gearTop(p, g)
    for (let v = g === 1 ? 0.5 : gearTop(p, g - 1) * 0.98; v <= top; v += top / 60) pts.push(`${sx(v * 3.6, xMax)},${sy(wheelForce(p, g, v), yMax)}`)
    lines.push(pts.join(' '))
  }
  const dragPts: string[] = []
  for (let k = 0; k <= 80; k++) { const v = (xMax / 3.6) * (k / 80); dragPts.push(`${sx(v * 3.6, xMax)},${sy(Math.min(yMax, drag(p, v)), yMax)}`) }
  return (
    <Panel title="Wheel force vs. drag" right="onde cruzam = velocidade final">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Força na roda por marcha e arrasto">
        <Axes xMax={xMax} yMax={yMax} xUnit="km/h" yUnit="m/s²" xTicks={ticks(xMax, 4)} yTicks={ticks(yMax, 4)} />
        {lines.map((d, i) => <polyline key={i} points={d} fill="none" stroke="#ECD3B5" strokeWidth="1.4" />)}
        <polyline points={dragPts.join(' ')} fill="none" stroke="rgba(236,211,181,0.55)" strokeWidth="1.2" strokeDasharray="3 3" />
        <line x1={sx(sim.top.kmh, xMax)} x2={sx(sim.top.kmh, xMax)} y1={PAD.t} y2={H - PAD.b} stroke="#800020" strokeWidth="1.5" />
        <text x={sx(sim.top.kmh, xMax) - 3} y={PAD.t + 8} textAnchor="end" className="font-mono" fontSize="8" fill="#ECD3B5">{sim.top.kmh.toFixed(0)} km/h</text>
      </svg>
      <Legend items={[['#ECD3B5', 'Força na roda, marcha em uso'], ['rgba(236,211,181,0.55)', 'Arrasto + rolagem', true], ['#800020', 'Velocidade final']]} />
    </Panel>
  )
}

function SpeedChart({ run, refRun, refLabel }: { run: Run; refRun: Run; refLabel: string }) {
  const vMax = Math.max(...run.samples.map((s) => s.v), ...refRun.samples.map((s) => s.v)) * 3.6
  const yMax = Math.max(50, Math.ceil(vMax / 50) * 50)
  const line = (r: Run) => r.samples.filter((s) => s.x <= 1000).map((s) => `${sx(s.x, 1000)},${sy(s.v * 3.6, yMax)}`).join(' ')
  return (
    <Panel title="Speed over distance" right="1000 m parado">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Velocidade por distância">
        <Axes xMax={1000} yMax={yMax} xUnit="m" yUnit="km/h" xTicks={[0, 250, 500, 750, 1000]} yTicks={ticks(yMax, 4)} />
        <polyline points={line(refRun)} fill="none" stroke="rgba(236,211,181,0.35)" strokeWidth="1.2" strokeDasharray="4 3" />
        <polyline points={line(run)} fill="none" stroke="#ECD3B5" strokeWidth="1.6" />
        {run.shifts.filter((s) => s.x <= 1000).map((s, i) => <circle key={i} cx={sx(s.x, 1000)} cy={sy(s.v * 3.6, yMax)} r="2.5" fill="#000" stroke="#ECD3B5" />)}
        <text x={W - PAD.r} y={PAD.t + 8} textAnchor="end" className="font-mono" fontSize="8" fill="rgba(236,211,181,0.55)">{refLabel} {refRun.t1000?.toFixed(2) ?? '—'} s</text>
        <text x={W - PAD.r} y={PAD.t + 18} textAnchor="end" className="font-mono" fontSize="8" fill="#ECD3B5">Seu setup {run.t1000?.toFixed(2) ?? '—'} s</text>
      </svg>
      <Legend items={[['#ECD3B5', 'Seu setup'], ['rgba(236,211,181,0.35)', refLabel, true], ['#ECD3B5', '○ troca de marcha']]} />
    </Panel>
  )
}

function DragRace({ run }: { run: Run }) {
  const [opp, setOpp] = useState<string>('super')
  const oppRun = useMemo(() => {
    const [id, up] = opp.split(':') as [ClassId, string?]
    const base = CLASSES.find((c) => c.id === id)!.base
    return summarize(up ? upgraded(base) : base).run
  }, [opp])
  const oppName = `${CLASSES.find((c) => c.id === opp.split(':')[0])!.label}${opp.includes(':') ? ' upgraded' : ''}`
  const tA = run.t1000 ?? Infinity, tB = oppRun.t1000 ?? Infinity
  const end = Math.min(60, Math.max(Number.isFinite(tA) ? tA : 0, Number.isFinite(tB) ? tB : 0))
  const pb = usePlayback(end, 3, [run, oppRun])
  const xA = Math.min(1000, at(run, pb.t).x), xB = Math.min(1000, at(oppRun, pb.t).x)
  const diff = Number.isFinite(tA) && Number.isFinite(tB) ? tA - tB : null
  const lane = (who: string, x: number, mine: boolean) => (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{who}</span>
      <div className="relative h-6 border-y border-sand/10">
        {[250, 500, 750].map((m) => <span key={m} className="absolute inset-y-0 w-px bg-sand/10" style={{ left: `${m / 10}%` }} />)}
        <span className="absolute inset-y-0 right-0 w-1 bg-[repeating-linear-gradient(0deg,#ECD3B5_0_3px,#000_3px_6px)]" />
        <span className={`absolute top-1 h-4 w-8 rounded-[2px] ${mine ? 'bg-wine' : 'bg-sand/55'}`} style={{ left: `calc(${x / 10}% - ${x / 1000 * 32}px)` }} />
      </div>
    </div>
  )
  return (
    <Panel title="Drag race, 1000 m">
      <div className="flex gap-2">
        <select value={opp} onChange={(e) => setOpp(e.target.value)} aria-label="Oponente" className="h-7 min-w-0 flex-1 rounded-[2px] border border-sand/20 bg-ink-800 px-2 text-xs text-sand outline-none">
          {CLASSES.flatMap((c) => [<option key={c.id} value={c.id}>{c.label} de série</option>, <option key={`${c.id}:up`} value={`${c.id}:up`}>{c.label} upgraded</option>])}
        </select>
        <button type="button" className={btn('primary')} onClick={pb.play}>Race</button>
      </div>
      <div className="flex flex-col gap-2 rounded-[2px] border border-sand/10 bg-ink-800 p-3">
        {lane('Seu setup', xA, true)}
        {lane(oppName, xB, false)}
        <div className="flex justify-between font-mono text-[10px] tabular-nums text-sand/35"><span>0 m</span><span>250</span><span>500</span><span>750</span><span>1000 m</span></div>
      </div>
      <div className="grid grid-cols-3 items-end">
        <div className="flex flex-col"><span className="font-mono text-lg font-semibold tabular-nums text-sand">{Number.isFinite(tA) ? `${tA.toFixed(2)} s` : '—'}</span><span className="text-[11px] text-sand/55">seu setup</span></div>
        <div className="flex flex-col items-center"><span className="font-mono text-lg font-semibold tabular-nums text-sand">{pb.t.toFixed(2)}</span><span className="font-mono text-[10px] text-sand/35">s · 3× tempo</span></div>
        <div className="flex flex-col items-end"><span className="font-mono text-lg font-semibold tabular-nums text-sand">{Number.isFinite(tB) ? `${tB.toFixed(2)} s` : '—'}</span><span className="text-[11px] text-sand/55">{oppName}</span></div>
      </div>
      {diff !== null ? <p className="font-mono text-[11px] tabular-nums text-sand/55">{diff < 0 ? `Seu setup vence por ${(-diff).toFixed(2)} s` : diff > 0 ? `${oppName} vence por ${diff.toFixed(2)} s` : 'Empate'}</p> : null}
    </Panel>
  )
}
