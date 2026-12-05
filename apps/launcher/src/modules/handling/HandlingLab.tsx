// Carros › Handling: Handling Lab. Editor do handling.meta com telemetria analítica (sem pista 3D).
// Layout: topo · coluna de parâmetros (largura fixa) · grade 4 métricas + 2×2 cartões · nota do modelo.
// A exportação passa por save_export (tokens e marca do plano FREE aplicados pelo núcleo Rust).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { zip } from '../../animator/export/zip'
import { api, canExport } from '../../api'
import { btn } from '../../app/buttons'
import { Icon } from '../../app/icons'
import { CostTag, ShieldToggle, useTokens } from '../../app/plan'
import { errorMessage } from '../../messages'
import { Handling, template } from '../vehicle/handling'
import { vehicleStore } from '../vehicle/store'
import { CLASSES, FIELDS, TABS, upgraded, type ClassId, type Field, type Tab } from './fields'
import { at, braking, drag, fmtLap, forceCurve, lateralG, LAP_METERS, sanityCheck, summarize, type Params, type Run, type Summary } from './model'
import { tr } from '../../i18n'

type Source = ClassId | 'vehicle' | 'file'
const ALL_KEYS = Object.values(FIELDS).flat()
const cls = (id: ClassId) => CLASSES.find((c) => c.id === id)!
const CARD = 'vl-cut-sm border border-sand/10 bg-ink-900'
const MONO_LABEL = 'font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55'
const ord = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`
const SAND = '#FFFFFF', WINE = '#FFFFFF', DIM = 'rgba(255,255,255,0.35)', FAINT = 'rgba(255,255,255,0.08)'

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

/** Classe mais próxima pelos valores de motor (rótulo SPORT/SUPER… ao lado de Vehicle). */
function nearestClass(p: Params): ClassId {
  let best: ClassId = 'sport', score = Infinity
  for (const c of CLASSES) {
    const d = Math.abs((p.fInitialDriveForce ?? 0) - c.base.fInitialDriveForce!) / 0.1 + Math.abs((p.fInitialDriveMaxFlatVel ?? 0) - c.base.fInitialDriveMaxFlatVel!) / 10 + Math.abs((p.fTractionCurveMax ?? 0) - c.base.fTractionCurveMax!) / 0.3
    if (d < score) { score = d; best = c.id }
  }
  return best
}

const TOUR: Array<[string, string]> = [
  ['Vehicle', tr('Escolha uma base (SPORT, SUPER…), o carro aberto no Vehicle Editor ou solte seu handling.meta.')],
  ['Parâmetros', tr('Cada linha mostra o nome, a chave XML exata, o que faz, o valor e a faixa típica da classe. Arraste ou digite.')],
  ['Métricas', tr('Final, 0–100, quarto de milha e volta recalculam na hora, sem rodar nada no jogo.')],
  ['Gráficos', tr('Força na roda × arrasto mostra por que a final é essa; velocidade × distância compara com a referência.')],
  ['Exportar', tr('Download resource gera o .zip para o FiveM (FREE: 10 tokens e cabeçalho VELLUM Free). Copy copia só o Item.')],
]

export function HandlingLab() {
  const vehicle = useSyncExternalStore(vehicleStore.subscribe, vehicleStore.get)
  const vHandling = useSyncExternalStore(vehicleStore.subscribe, vehicleStore.handling)
  const tokens = useTokens()
  const [source, setSource] = useState<Source>(vHandling ? 'vehicle' : 'sport')
  const [xml, setXml] = useState(() => vHandling?.xml ?? xmlFromParams('VELLUM_SPORT', cls('sport').base))
  const [name, setName] = useState(() => vHandling?.name ?? 'VELLUM_SPORT')
  const [original, setOriginal] = useState(xml)
  const [tab, setTab] = useState<Tab>('engine')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [upgradedOn, setUpgradedOn] = useState(false)
  const [tour, setTour] = useState<number | null>(null)
  const beforeUpgrade = useRef<string | null>(null)
  // Setup B: segundo handling.meta para comparar no gráfico, nas métricas e no drag race.
  const [setupB, setSetupB] = useState<{ name: string; xml: string } | null>(null)

  const handling = useMemo(() => { try { return new Handling(xml, name) } catch { return null } }, [xml, name])
  const classId: ClassId = source === 'vehicle' || source === 'file' ? nearestClass(handling ? paramsOf(handling, {}) : {}) : source
  const klass = cls(classId)
  const params = useMemo(() => (handling ? paramsOf(handling, klass.base) : klass.base), [handling, klass])
  const sim = useMemo(() => summarize(params), [params])
  const refStock = useMemo(() => summarize(klass.base), [klass])
  const refUp = useMemo(() => summarize(upgraded(klass.base)), [klass])
  const paramsB = useMemo(() => { if (!setupB) return null; try { return paramsOf(new Handling(setupB.xml, setupB.name), klass.base) } catch { return null } }, [setupB, klass])
  const simB = useMemo(() => (paramsB ? summarize(paramsB) : null), [paramsB])
  const checks = useMemo(() => sanityCheck(params, xml), [params, xml])

  // Com o carro do Vehicle Editor como fonte, as edições também vão para o pacote de lá.
  useEffect(() => {
    if (source === 'vehicle' && vHandling && vHandling.xml !== xml) vehicleStore.setHandling({ ...vHandling, xml })
  }, [xml]) // eslint-disable-line react-hooks/exhaustive-deps

  const load = (nextXml: string, nextName: string, from: Source) => {
    setXml(nextXml); setOriginal(nextXml); setName(nextName); setSource(from); setUpgradedOn(false); beforeUpgrade.current = null
  }
  const pickSource = (s: Source) => {
    if (s === 'vehicle' && vHandling) load(vHandling.xml, vHandling.name, 'vehicle')
    else if (s !== 'vehicle' && s !== 'file') load(xmlFromParams(`VELLUM_${s.toUpperCase()}`, cls(s).base), `VELLUM_${s.toUpperCase()}`, s)
  }
  const setValue = (f: Field, v: number) => {
    if (!handling || !Number.isFinite(v)) return // campo vazio/inválido: não grava NaN no handling.meta
    handling.set(f.key, Math.min(f.max, Math.max(f.min, v)), f.int)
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
    } catch (e) { setMsg(e instanceof Error ? e.message : tr('handling.meta inválido.')) }
  }

  const uploadB = async (file: File | undefined) => {
    if (!file) return
    try {
      const text = await file.text()
      const h = new Handling(text, '')
      setSetupB({ name: h.name || file.name.replace(/\.[^.]+$/, ''), xml: text })
      setMsg(`Setup B: ${h.name || file.name} carregado para comparar.`)
    } catch (e) { setMsg(e instanceof Error ? e.message : tr('handling.meta inválido.')) }
  }

  const free = !!tokens && tokens.plan === 'free'
  const itemXml = () => (handling ? `${free ? '<!-- Created with VELLUM Free -->\n' : ''}${handling.itemXml()}` : '')
  const download = async () => {
    if (!(await canExport('handling'))) return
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

  const solid = 'inline-flex h-7 shrink-0 items-center vl-cut-sm border border-sand bg-sand px-2.5 text-xs font-medium text-ink'

  return (
    <div className="flex h-full min-w-0 flex-col bg-ink">
      {/* Topo */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-sand/10 px-4">
        <span className="grid size-8 shrink-0 place-items-center vl-cut-sm border border-sand/20 bg-ink-900"><Icon name="gauge" className="h-4 w-4 text-sand" /></span>
        <span className="shrink-0 text-sm font-semibold text-sand">{tr('Handling Lab')}</span>
        <span className="min-w-0 truncate text-xs text-sand/35">{tr('edits apply instantly')}</span>
        <span className="ml-auto hidden font-mono text-[11px] text-sand/35 sm:inline">{tr('Recomputes as you drag')}</span>
        <button type="button" className={btn()} onClick={() => setTour(0)}>{tr('Show tour')}</button>
      </header>
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-4 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}

      <div className="flex min-h-0 flex-1">
        {/* Coluna esquerda */}
        <aside className="flex w-[320px] shrink-0 flex-col border-r border-sand/10 bg-ink-900 text-xs">
          <div className="flex flex-col gap-2.5 border-b border-sand/10 p-4">
            <div className="flex items-center justify-between"><span className="font-semibold text-sand">{tr('Vehicle')}</span><span className={MONO_LABEL}>{klass.label}</span></div>
            <select value={source} onChange={(e) => pickSource(e.target.value as Source)} aria-label={tr('Vehicle')}
              className="h-9 vl-cut-sm border border-sand/20 bg-ink-800 px-2.5 text-sm text-sand outline-none focus:border-sand">
              {vHandling ? <option value="vehicle">{vehicle?.name ?? vHandling.name} {' '}{tr('(Vehicle Editor)')}</option> : null}
              {source === 'file' ? <option value="file">{name} {' '}{tr('(arquivo)')}</option> : null}
              {CLASSES.map((c) => <option key={c.id} value={c.id}>{c.label} stock</option>)}
            </select>
            <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void upload(e.dataTransfer.files[0]) }}
              className="flex cursor-pointer items-center gap-3 vl-cut-sm border border-dashed border-sand/20 px-3 py-3 text-sand/55 hover:border-sand/[0.38] hover:text-sand/75">
              <Icon name="upload" className="h-4 w-4 shrink-0" />
              <span className="leading-snug">{tr('Drop your')}{' '}<span className="font-mono text-sand/75">handling.meta</span> {' '}{tr('here or click to upload')}</span>
              <input type="file" accept=".meta,.xml" className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <div className="flex items-center gap-1.5">
              <button type="button" aria-pressed={!upgradedOn} className={upgradedOn ? btn() : solid}
                onClick={() => { if (beforeUpgrade.current) setXml(beforeUpgrade.current); beforeUpgrade.current = null; setUpgradedOn(false) }}>{tr('Stock')}</button>
              <button type="button" aria-pressed={upgradedOn} className={upgradedOn ? solid : btn()} disabled={upgradedOn}
                onClick={() => { beforeUpgrade.current = xml; applyParams(upgraded(params)); setUpgradedOn(true) }} title={tr('Aproximação: motor +20%, turbo +10%, transmissão e freios')}>{tr('Fully upgraded')}</button>
              <button type="button" className={`${btn()} ml-auto`} disabled={xml === original} onClick={() => { setXml(original); beforeUpgrade.current = null; setUpgradedOn(false) }}>{tr('Reset')}</button>
            </div>
            <div className="flex items-center gap-1.5 border-t border-sand/10 pt-2.5">
              <span className="shrink-0 font-semibold text-sand">{tr('Setup B')}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-sand/55" title={setupB?.name}>{setupB ? setupB.name : 'nenhum'}</span>
              <button type="button" className={btn()} disabled={!handling} title={tr('Guarda o setup atual como B para comparar enquanto edita')} onClick={() => handling && setSetupB({ name: `${name} (B)`, xml: handling.xml() })}>{tr('Save as B')}</button>
              <label className={`${btn()} cursor-pointer`} title={tr('Importar outro handling.meta como B')}>{tr('Import B')}<input type="file" accept=".meta,.xml" className="hidden" onChange={(e) => { void uploadB(e.target.files?.[0]); e.target.value = '' }} />
              </label>
              {setupB ? <button type="button" className={btn('ghost')} onClick={() => setSetupB(null)} aria-label={tr('Remover setup B')}>×</button> : null}
            </div>
          </div>
          <nav className="flex flex-wrap gap-1 border-b border-sand/10 px-4 py-3" role="tablist" aria-label={tr('Categorias')}>
            {TABS.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`h-7 vl-cut-sm border px-2.5 text-xs ${tab === k ? 'border-sand/20 bg-ink-800 text-sand' : 'border-transparent text-sand/55 hover:text-sand'}`}>{l}</button>
            ))}
          </nav>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {FIELDS[tab].map((f) => <ParamRow key={f.key} f={f} value={params[f.key] ?? f.min} range={klass.range[f.key]} classLabel={klass.label} onChange={(v) => setValue(f, v)} />)}
            {tab === 'brakes' ? <li className="px-4 py-3 font-mono text-[11px] tabular-nums text-sand/55">{tr('100–0 km/h estimado:')}{' '}{sim.brake100.toFixed(1)} m</li> : null}
            {tab === 'suspension' ? <li className="px-4 py-3 text-[11px] text-sand/35">{tr('Suspensão não entra nas métricas desta tela; confira no servidor.')}</li> : null}
          </ul>
          <div className="flex flex-col gap-2 border-t border-sand/10 p-4">
            <ShieldToggle />
            <button type="button" className={`${btn('primary', 'lg')} h-10 w-full text-sm`} disabled={!handling || busy} onClick={() => void download()}>
              {busy ? tr('Gerando…') : tr('Download resource (.zip)')}<CostTag action="handling" />
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={`${btn('secondary', 'lg')} h-10 text-sm`} disabled={!handling} title={tr('Só o bloco <Item type="CHandlingData">, para colar num handling.meta com vários carros')}
                onClick={() => void navigator.clipboard.writeText(itemXml()).then(() => setMsg(tr('Bloco <Item type="CHandlingData"> copiado: cole dentro de <HandlingData> do seu pack.'))).catch(() => setMsg(tr('Não foi possível copiar.')))}>{tr('Copy <Item>')}</button>
              <button type="button" className={`${btn('secondary', 'lg')} h-10 text-sm`} disabled={!handling}
                onClick={() => void navigator.clipboard.writeText(handling ? `${free ? '<!-- Created with VELLUM Free -->\n' : ''}${handling.xml()}` : '').then(() => setMsg(tr('handling.meta completo copiado.'))).catch(() => setMsg(tr('Não foi possível copiar.')))}>{tr('Copy full .meta')}</button>
            </div>
          </div>
        </aside>

        {/* Área principal */}
        <main className="min-w-0 flex-1 overflow-y-auto p-4">
          {checks.length ? (
            <div role="alert" className="mb-4 flex flex-col gap-1 vl-cut-sm border border-sand/40 bg-ink-800 px-3 py-2 text-xs text-sand">
              <span className={MONO_LABEL}>{tr('Physics sanity check')}</span>
              {checks.map((c, i) => <p key={i} className="flex gap-2"><span aria-hidden="true" className="font-mono text-sand/75">{c.level === 'error' ? '✕' : '!'}</span><span>{c.text}</span></p>)}
            </div>
          ) : null}
          <div className="grid grid-cols-4 gap-4">
            <Metric title={tr('Top speed')} value={sim.top.kmh.toFixed(0)} unit="km/h" sub={`in ${ord(sim.top.gear)} gear${simB ? ` · B ${simB.top.kmh.toFixed(0)}` : ''}`} />
            <Metric title={tr('0-100 km/h')} value={sim.run.t100 !== null ? sim.run.t100.toFixed(2) : '—'} unit="s" sub={`${sim.run.shiftsBefore100} shift${sim.run.shiftsBefore100 === 1 ? '' : 's'} before 100${simB ? ` · B ${simB.run.t100?.toFixed(2) ?? '—'}` : ''}`} />
            <Metric title={tr('Quarter mile')} value={sim.run.quarter ? sim.run.quarter.t.toFixed(2) : '—'} unit="s" sub={sim.run.quarter ? `trap ${sim.run.quarter.trapKmh.toFixed(0)} km/h${simB ? ` · B ${simB.run.quarter?.t.toFixed(2) ?? '—'}` : ''}` : tr('não completa')} />
            <Metric title={tr('Lap estimate')} value={fmtLap(sim.lap)} sub={simB ? `B ${fmtLap(simB.lap)}` : `${klass.label}, upgraded ${fmtLap(refUp.lap)}`} />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4">
            <FullThrottle sim={sim} />
            <ForceChart p={params} sim={sim} pB={paramsB} />
            <SpeedChart run={sim.run} refRun={simB?.run ?? refStock.run} refLabel={simB ? `Setup B · ${setupB?.name}` : `${klass.label} stock`} />
            <DragRace run={sim.run} runB={simB?.run ?? null} nameB={setupB?.name ?? null} />
            <BrakeGrip p={params} pB={paramsB} />
          </div>
          <p className="mt-4 max-w-[900px] text-[11px] leading-relaxed text-sand/35">
            {tr('Model: wheel force = fInitialDriveForce × 8.8 × gear ratio (1st +60%); torque flat to 80 % rpm, 55 % at redline; redline in top gear = 1.32 × fInitialDriveMaxFlatVel km/h; drag = fInitialDragCoeff × 0.0001 × v² + rolling; acceleration capped by fTractionCurveMax; shifts cut power for 0.5 / fClutchChangeRateScaleUpShift s; lap on a synthetic')}{' '}{(LAP_METERS / 1000).toFixed(1)} {' '}{tr('km track. Mass, suspension, inertia and turbo are not modelled. Estimates only: confirm final values on your FiveM server.')}</p>
        </main>
      </div>
      {tour !== null ? <Tour step={tour} onStep={setTour} /> : null}
    </div>
  )
}

function Tour({ step, onStep }: { step: number; onStep: (s: number | null) => void }) {
  const [title, text] = TOUR[step]!
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70" role="dialog" aria-modal="true" aria-label={tr('Tour do Handling Lab')}>
      <div className="flex w-[min(420px,92vw)] flex-col gap-3 vl-cut-sm border border-sand/20 bg-ink-900 p-5 text-xs text-sand/75">
        <p className="flex items-center gap-3 font-mono text-[10px] uppercase tabular-nums tracking-[0.16em] text-sand/55"><span aria-hidden="true" className="h-px w-6 bg-wine" />{step + 1} / {TOUR.length}</p>
        <p className="text-sm font-semibold text-sand">{title}</p>
        <p className="leading-relaxed">{text}</p>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn('ghost')} onClick={() => onStep(null)}>{tr('Fechar')}</button>
          {step > 0 ? <button type="button" className={btn()} onClick={() => onStep(step - 1)}>{tr('Voltar')}</button> : null}
          <button type="button" className={btn('primary')} onClick={() => onStep(step + 1 < TOUR.length ? step + 1 : null)}>{step + 1 < TOUR.length ? tr('Próximo') : tr('Concluir')}</button>
        </div>
      </div>
    </div>
  )
}

function ParamRow({ f, value, range, classLabel, onChange }: { f: Field; value: number; range?: [number, number]; classLabel: string; onChange: (v: number) => void }) {
  const clamped = Math.min(f.max, Math.max(f.min, value))
  const pct = ((clamped - f.min) / (f.max - f.min)) * 100
  const digits = f.int ? 0 : f.step < 0.01 ? 3 : f.step < 1 ? 2 : 0
  return (
    <li className="flex flex-col gap-1.5 border-b border-sand/10 px-4 py-3">
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-sand">{f.label}</span>
        <input type="number" value={Number(value.toFixed(digits))} step={f.step} min={f.min} max={f.max} aria-label={`${f.label} valor`}
          onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(v) }}
          className="h-6 w-20 vl-cut-sm border border-transparent bg-transparent px-1 text-right font-mono text-[13px] font-semibold tabular-nums text-sand outline-none hover:border-sand/20 focus:border-sand focus:bg-ink-800" />
      </div>
      <span className="-mt-1 font-mono text-[10px] text-sand/35">{f.key}{f.inModel ? '' : tr(' · não entra nas métricas')}</span>
      <p className="text-[11px] leading-snug text-sand/55">{f.help}</p>
      <div className="grid grid-cols-[44px_1fr_44px] items-center gap-2 font-mono text-[10px] tabular-nums text-sand/35">
        <span>{f.min}</span>
        <input type="range" min={f.min} max={f.max} step={f.step} value={clamped} onChange={(e) => onChange(Number(e.target.value))} className="vl-range" style={{ '--p': `${pct}%` } as unknown as CSSProperties} aria-label={f.label} />
        <span className="text-right">{f.max}</span>
      </div>
      {range ? <span className="font-mono text-[10px] tabular-nums text-sand/35">{classLabel.charAt(0) + classLabel.slice(1).toLowerCase()} cars: {range[0]}–{range[1]}{f.unit ? ` ${f.unit}` : ''}</span> : null}
    </li>
  )
}

function Metric({ title, value, unit, sub }: { title: string; value: string; unit?: string; sub: string }) {
  return (
    <div className={`${CARD} flex min-w-0 flex-col gap-1.5 px-4 py-3.5`}>
      <span className={MONO_LABEL}>{title}</span>
      <span className="truncate font-mono text-[28px] font-semibold leading-none tabular-nums text-sand">{value}{unit ? <span className="ml-1 text-xs font-normal text-sand/55">{unit}</span> : null}</span>
      <span className="truncate font-mono text-[11px] tabular-nums text-sand/55">{sub}</span>
    </div>
  )
}

function Card({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${CARD} flex min-w-0 flex-col gap-3 p-4`}>
      <div className="flex items-center gap-2"><span className="text-[13px] font-semibold text-sand">{title}</span><span className="ml-auto truncate font-mono text-[11px] tabular-nums text-sand/35">{right}</span></div>
      {children}
    </section>
  )
}

/** Animação em tempo simulado (velocidade × real); parada, mostra o fim. */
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

/** Mostrador de 270° com marcas numeradas e faixa bordô opcional. */
function Gauge({ value, max, text, unit, ticks, warnFrom }: { value: number; max: number; text: string; unit: string; ticks: number[]; warnFrom?: number }) {
  const a0 = Math.PI * 0.75, span = Math.PI * 1.5, r = 38
  const pt = (k: number, rr = r) => [60 + rr * Math.cos(a0 + span * k), 58 + rr * Math.sin(a0 + span * k)] as const
  const arc = (k0: number, k1: number) => { const [x0, y0] = pt(k0), [x1, y1] = pt(k1); return `M${x0} ${y0} A${r} ${r} 0 ${span * (k1 - k0) > Math.PI ? 1 : 0} 1 ${x1} ${y1}` }
  const k = Math.max(0, Math.min(1, value / max))
  return (
    <svg viewBox="0 0 120 108" className="h-auto min-w-0 max-w-[138px] flex-1" role="img" aria-label={`${text} ${unit}`}>
      <path d={arc(0, 1)} fill="none" stroke={FAINT} strokeWidth="5" />
      {warnFrom !== undefined ? <path d={arc(warnFrom, 1)} fill="none" stroke={WINE} strokeWidth="5" /> : null}
      {k > 0.002 ? <path d={arc(0, k)} fill="none" stroke={SAND} strokeWidth="5" /> : null}
      {ticks.map((tv) => { const [x, y] = pt(tv / max, r + 11); return <text key={tv} x={x} y={y + 2} textAnchor="middle" fontSize="7" fill={DIM} className="font-mono">{tv}</text> })}
      <text x="60" y="62" textAnchor="middle" fontSize="20" fontWeight="600" fill={SAND} className="font-mono">{text}</text>
      <text x="60" y="76" textAnchor="middle" fontSize="7" fill={DIM} className="font-mono">{unit}</text>
    </svg>
  )
}

function FullThrottle({ sim }: { sim: Summary }) {
  const run = sim.run
  const end = run.samples[run.samples.length - 1]!.t
  const pb = usePlayback(end, 2, [run])
  const s = at(run, pb.t)
  const vMax = Math.max(100, Math.ceil(sim.top.kmh / 50) * 50)
  return (
    <Card title={tr('Full-throttle run')} right={pb.playing ? `t = ${pb.t.toFixed(1)} s` : `done, ${end.toFixed(1)} s`}>
      <div className="flex items-center justify-between gap-2">
        <Gauge value={s.v * 3.6} max={vMax} text={(s.v * 3.6).toFixed(0)} unit="KM/H" ticks={Array.from({ length: vMax / 50 }, (_, i) => (i + 1) * 50)} />
        <Gauge value={s.rpm * 100} max={100} text={`${Math.round(s.rpm * 100)}%`} unit="RPM %" ticks={[20, 40, 60, 80]} warnFrom={0.85} />
        <div className="flex w-[88px] shrink-0 flex-col items-center gap-1 vl-cut-sm border border-sand/20 bg-ink-800 py-3">
          <span className={MONO_LABEL}>{tr('Gear')}</span>
          <span className="font-mono text-4xl font-semibold leading-none tabular-nums text-sand">{s.gear}</span>
          <span className="font-mono text-[10px] tabular-nums text-sand/55">of {sim.gears}</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] tabular-nums text-sand/55">{sim.gears} {' '}{tr('gears ·')}{' '}{run.shifts.length} {' '}{tr('shifts ·')}{' '}{run.t1000 !== null ? `${run.t1000.toFixed(1)} s to 1000 m` : tr('não chega a 1000 m')}</span>
        <button type="button" className={btn()} onClick={pb.play}>{tr('Replay run')}</button>
      </div>
    </Card>
  )
}

// ---- gráficos (SVG, eixos e grade discretos)
const W = 440, H = 200, PAD = { l: 30, r: 12, t: 14, b: 24 }
const sx = (v: number, max: number) => PAD.l + (v / max) * (W - PAD.l - PAD.r)
const sy = (v: number, max: number) => H - PAD.b - (v / max) * (H - PAD.t - PAD.b)
const ticksOf = (max: number, n: number) => Array.from({ length: n + 1 }, (_, i) => Math.round((max / n) * i))
function Axes({ xMax, yMax, xUnit, yUnit, xTicks, yTicks }: { xMax: number; yMax: number; xUnit: string; yUnit: string; xTicks: number[]; yTicks: number[] }) {
  return (
    <g className="font-mono" fontSize="8">
      {yTicks.map((y) => <g key={`y${y}`}><line x1={PAD.l} x2={W - PAD.r} y1={sy(y, yMax)} y2={sy(y, yMax)} stroke={FAINT} /><text x={PAD.l - 6} y={sy(y, yMax) + 3} textAnchor="end" fill={DIM}>{y}</text></g>)}
      {xTicks.map((x) => <g key={`x${x}`}><line x1={sx(x, xMax)} x2={sx(x, xMax)} y1={PAD.t} y2={H - PAD.b} stroke={FAINT} /><text x={sx(x, xMax)} y={H - 10} textAnchor="middle" fill={DIM}>{x}</text></g>)}
      <text x={W - PAD.r} y={H - 1} textAnchor="end" fill={DIM}>{xUnit}</text>
      <text x={PAD.l} y={PAD.t - 5} fill={DIM}>{yUnit}</text>
    </g>
  )
}
function Legend({ items }: { items: Array<{ text: string; kind: 'line' | 'dash' | 'dot' | 'ring'; color?: string }> }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-sand/55">
      {items.map((i) => (
        <span key={i.text} className="flex items-center gap-1.5">
          {i.kind === 'dot' ? <span className="size-1.5 rounded-full" style={{ background: i.color }} />
            : i.kind === 'ring' ? <span className="size-2 rounded-full border border-sand" />
              : <span className="inline-block w-4 border-t" style={{ borderColor: i.color ?? SAND, borderStyle: i.kind === 'dash' ? 'dashed' : 'solid' }} />}
          {i.text}
        </span>
      ))}
    </div>
  )
}

/** Catmull-Rom → Bézier cúbica: curva suave passando por todos os pontos, sem quinas. */
function smoothPath(pts: Array<[number, number]>): string {
  if (pts.length < 2) return ''
  let d = `M${pts[0]![0].toFixed(1)},${pts[0]![1].toFixed(1)}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(pts.length - 1, i + 2)]!
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += ` C${c1[0]!.toFixed(1)},${c1[1]!.toFixed(1)} ${c2[0]!.toFixed(1)},${c2[1]!.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`
  }
  return d
}

function ForceChart({ p, sim, pB }: { p: Params; sim: Summary; pB: Params | null }) {
  // Amostra contínua a cada 2 km/h, de 0 até a final, na marcha engatada em cada velocidade.
  const curve = useMemo(() => forceCurve(p, 2), [p])
  const curveB = useMemo(() => (pB ? forceCurve(pB, 2) : null), [pB])
  const topB = curveB?.at(-1)?.kmh ?? 0
  const xMax = Math.max(50, Math.ceil((Math.max(sim.top.kmh, topB) * 1.08) / 50) * 50)
  const yMax = Math.max(4, Math.ceil(Math.max(...curve.map((c) => c.force), ...(curveB ?? []).map((c) => c.force)) + 1))
  const toPts = (c: Array<{ kmh: number; force: number }>) => c.map((x) => [sx(x.kmh, xMax), sy(Math.min(yMax, x.force), yMax)] as [number, number])
  const dragPts = Array.from({ length: 61 }, (_, i) => { const v = (xMax / 3.6) * (i / 60); return [sx(v * 3.6, xMax), sy(Math.min(yMax, drag(p, Math.max(0.5, v))), yMax)] as [number, number] })
  // Número de cada marcha no meio do trecho em que ela está engatada.
  const labels: Array<{ g: number; x: number; y: number }> = []
  for (let i = 0; i < curve.length;) {
    let j = i
    while (j + 1 < curve.length && curve[j + 1]!.gear === curve[i]!.gear) j++
    const mid = curve[Math.floor((i + j) / 2)]!
    labels.push({ g: mid.gear, x: sx(mid.kmh, xMax), y: sy(Math.min(yMax, mid.force), yMax) - 6 })
    i = j + 1
  }
  const tx = sx(sim.top.kmh, xMax)
  return (
    <Card title={tr('Wheel force vs. drag')} right={tr('where they cross is your top speed')}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={tr('Força na roda e arrasto por velocidade')}>
        <Axes xMax={xMax} yMax={yMax} xUnit="km/h" yUnit="m/s²" xTicks={ticksOf(xMax, 4)} yTicks={ticksOf(yMax, 4)} />
        {curveB ? <path d={smoothPath(toPts(curveB))} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.3" strokeDasharray="5 3" /> : null}
        <path d={smoothPath(toPts(curve))} fill="none" stroke={SAND} strokeWidth="1.6" />
        {labels.map((l) => <text key={`l${l.g}`} x={l.x} y={l.y} textAnchor="middle" fontSize="8" fill={SAND} className="font-mono">{l.g}</text>)}
        <path d={smoothPath(dragPts)} fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="1.2" strokeDasharray="3 3" />
        <line x1={tx} x2={tx} y1={PAD.t} y2={H - PAD.b} stroke={WINE} strokeWidth="1.5" />
        <text x={tx - 4} y={PAD.t + 8} textAnchor="end" fontSize="8" fill={SAND} className="font-mono">{sim.top.kmh.toFixed(0)} km/h</text>
      </svg>
      <Legend items={[{ text: tr('Wheel force, gear in use'), kind: 'line' }, ...(curveB ? [{ text: tr('Setup B'), kind: 'dash' as const, color: 'rgba(255,255,255,0.45)' }] : []), { text: tr('Drag + rolling'), kind: 'dash', color: 'rgba(255,255,255,0.6)' }, { text: tr('Top speed'), kind: 'dot', color: WINE }]} />
    </Card>
  )
}

/** Frenagem 100–0 e aderência lateral máxima (abas Grip e Brakes). */
function BrakeGrip({ p, pB }: { p: Params; pB: Params | null }) {
  const b = braking(p)
  const bB = pB ? braking(pB) : null
  const lat = [60, 120, 180].map((k) => ({ k, g: lateralG(p, k), gB: pB ? lateralG(pB, k) : null }))
  return (
    <Card title={tr('Braking & G-force')} right={tr('from Grip and Brakes')}>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <span className={MONO_LABEL}>{tr('100–0 km/h')}</span>
          <span className="font-mono text-[28px] font-semibold leading-none tabular-nums text-sand">{b.meters.toFixed(1)}<span className="ml-1 text-xs font-normal text-sand/55">m</span></span>
          <span className="font-mono text-[11px] tabular-nums text-sand/55">{b.decelG.toFixed(2)} {' '}{tr('G · limited by')}{' '}{b.limitedBy}{bB ? ` · B ${bB.meters.toFixed(1)} m` : ''}</span>
        </div>
        <div className="flex flex-col gap-1">
          <span className={MONO_LABEL}>{tr('Max lateral grip')}</span>
          {lat.map((l) => (
            <span key={l.k} className="flex justify-between font-mono text-[12px] tabular-nums text-sand"><span className="text-sand/55">{l.k} km/h</span><span>{l.g.toFixed(2)} G{l.gB !== null ? <span className="ml-2 text-sand/45">B {l.gB.toFixed(2)}</span> : null}</span></span>
          ))}
        </div>
      </div>
      <p className="text-[11px] leading-snug text-sand/35">{tr('Brake decel = min(fBrakeForce × 8, fTractionCurveMax × 0.55 g). Lateral = fTractionCurveMax × 0.5, plus fDownforceModifier with speed. Estimates.')}</p>
    </Card>
  )
}

function SpeedChart({ run, refRun, refLabel }: { run: Run; refRun: Run; refLabel: string }) {
  const vMax = Math.max(...run.samples.map((s) => s.v), ...refRun.samples.map((s) => s.v)) * 3.6
  const yMax = Math.max(50, Math.ceil(vMax / 50) * 50)
  const within = (r: Run) => r.samples.filter((s) => s.x <= 1000)
  const line = (r: Run) => within(r).map((s) => `${sx(s.x, 1000)},${sy(s.v * 3.6, yMax)}`).join(' ')
  const yA = sy((within(run).at(-1)?.v ?? 0) * 3.6, yMax), yB = sy((within(refRun).at(-1)?.v ?? 0) * 3.6, yMax)
  // Rótulos no fim das curvas sem sobrepor.
  const [labA, labB] = Math.abs(yA - yB) < 11 ? (yA <= yB ? [yA - 8, yA + 12] : [yA + 12, yA - 8]) : [yA - 5, yB - 5]
  return (
    <Card title={tr('Speed over distance')} right={tr('1000 m from standstill')}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={tr('Velocidade por distância')}>
        <Axes xMax={1000} yMax={yMax} xUnit="m" yUnit="km/h" xTicks={[0, 250, 500, 750, 1000]} yTicks={ticksOf(yMax, 4)} />
        <polyline points={line(refRun)} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.3" />
        <polyline points={line(run)} fill="none" stroke={SAND} strokeWidth="1.8" />
        {refRun.shifts.filter((s) => s.x <= 1000).map((s, i) => <circle key={`r${i}`} cx={sx(s.x, 1000)} cy={sy(s.v * 3.6, yMax)} r="2" fill="#0C0C0C" stroke="rgba(255,255,255,0.45)" />)}
        {run.shifts.filter((s) => s.x <= 1000).map((s, i) => <circle key={i} cx={sx(s.x, 1000)} cy={sy(s.v * 3.6, yMax)} r="2.4" fill="#0C0C0C" stroke={SAND} />)}
        <text x={W - PAD.r - 2} y={labB} textAnchor="end" fontSize="8" fill="rgba(255,255,255,0.6)" className="font-mono">{refLabel} {refRun.t1000?.toFixed(2) ?? '—'} s</text>
        <text x={W - PAD.r - 2} y={labA} textAnchor="end" fontSize="8" fontWeight="600" fill={SAND} className="font-mono">{tr('Your setup')}{' '}{run.t1000?.toFixed(2) ?? '—'} s</text>
      </svg>
      <Legend items={[{ text: tr('Your setup'), kind: 'line' }, { text: refLabel, kind: 'line', color: 'rgba(255,255,255,0.45)' }, { text: tr('Gear change'), kind: 'ring' }]} />
    </Card>
  )
}

/** Silhueta simples de carro (vista de cima), sem marca. */
function Car({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 48 20" className="h-5 w-12" aria-hidden="true">
      <rect x="1" y="3" width="46" height="14" rx="5" fill={color} />
      <rect x="15" y="5" width="14" height="10" rx="2" fill="#000" opacity="0.45" />
      <rect x="6" y="1" width="7" height="3" rx="1" fill="#000" /><rect x="34" y="1" width="7" height="3" rx="1" fill="#000" />
      <rect x="6" y="16" width="7" height="3" rx="1" fill="#000" /><rect x="34" y="16" width="7" height="3" rx="1" fill="#000" />
    </svg>
  )
}

function DragRace({ run, runB, nameB }: { run: Run; runB: Run | null; nameB: string | null }) {
  const [opp, setOpp] = useState<string>('super:up')
  // Com Setup B carregado, ele vira o oponente padrão.
  useEffect(() => { if (runB) setOpp('B') }, [runB])
  const oppRun = useMemo(() => {
    if (opp === 'B' && runB) return runB
    const [id, up] = (opp === 'B' ? 'super:up' : opp).split(':') as [ClassId, string?]
    const base = cls(id).base
    return summarize(up ? upgraded(base) : base).run
  }, [opp, runB])
  const oppName = opp === 'B' && runB ? `Setup B · ${nameB ?? ''}` : `${cls(opp.split(':')[0] as ClassId).label}${opp.includes(':') ? ' upgraded' : ' stock'}`
  const tA = run.t1000 ?? Infinity, tB = oppRun.t1000 ?? Infinity
  const end = Math.min(60, Math.max(Number.isFinite(tA) ? tA : 0, Number.isFinite(tB) ? tB : 0))
  const pb = usePlayback(end, 4, [run, oppRun])
  const [started, setStarted] = useState(false)
  useEffect(() => setStarted(false), [run, oppRun])
  const shown = started ? pb.t : 0
  const xA = Math.min(1000, at(run, shown).x), xB = Math.min(1000, at(oppRun, shown).x)
  const left = (x: number) => `calc(${(x / 1000) * 100}% - ${(x / 1000) * 48}px)`
  const lane = (who: string, x: number, color: string) => (
    <div className="relative h-[52px]">
      <span className="absolute left-0 top-1 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{who}</span>
      <span className="absolute bottom-1" style={{ left: left(x) }}><Car color={color} /></span>
    </div>
  )
  return (
    <Card title={tr('Drag race, 1000 m')} right={<span className="inline-flex gap-1" aria-hidden="true"><span className="size-1.5 rounded-full bg-sand/20" /><span className="size-1.5 rounded-full bg-sand/20" /><span className="size-1.5 rounded-full bg-sand/20" /></span>}>
      <div className="flex gap-2">
        <select value={opp} onChange={(e) => setOpp(e.target.value)} aria-label={tr('Oponente')} className="h-9 min-w-0 flex-1 vl-cut-sm border border-sand/20 bg-ink-800 px-2.5 text-sm text-sand outline-none focus:border-sand">
          {runB ? <option value="B">{tr('Setup B ·')}{' '}{nameB}</option> : null}
          {CLASSES.flatMap((c) => [<option key={c.id} value={c.id}>{c.label} stock</option>, <option key={`${c.id}:up`} value={`${c.id}:up`}>{c.label} upgraded</option>])}
        </select>
        <button type="button" className={`${btn('primary')} h-9 px-4`} onClick={() => { setStarted(true); pb.play() }}>{tr('Race')}</button>
      </div>
      <div className="relative vl-cut-sm border border-sand/10 bg-ink-800 px-3 pb-6 pt-2">
        <div className="pointer-events-none absolute inset-x-3 bottom-6 top-2">
          {[250, 500, 750].map((m) => <span key={m} className="absolute inset-y-0 w-px bg-sand/10" style={{ left: `${m / 10}%` }} />)}
          <span className="absolute inset-x-0 top-1/2 border-t border-dashed border-sand/10" />
          <span className="absolute inset-y-0 right-0 w-1.5 bg-[repeating-linear-gradient(0deg,#FFFFFF_0_4px,#171717_4px_8px)]" />
        </div>
        {lane('Your setup', xA, SAND)}
        {lane(oppName, xB, 'rgba(255,255,255,0.45)')}
        <div className="absolute inset-x-3 bottom-1.5 flex justify-between font-mono text-[10px] tabular-nums text-sand/35"><span>0 m</span><span>250</span><span>500</span><span>750</span><span>1000 m</span></div>
      </div>
      <div className="grid grid-cols-3 items-end">
        <div className="flex flex-col"><span className="font-mono text-xl font-semibold tabular-nums text-sand">{Number.isFinite(tA) ? `${tA.toFixed(2)} s` : '—'}</span><span className="text-[11px] text-sand/55">{tr('your setup')}</span></div>
        <div className="flex flex-col items-center"><span className="font-mono text-xl font-semibold tabular-nums text-sand">{shown.toFixed(2)}</span><span className="font-mono text-[10px] text-sand/35">{tr('s · 4× time')}</span></div>
        <div className="flex flex-col items-end"><span className="font-mono text-xl font-semibold tabular-nums text-sand">{Number.isFinite(tB) ? `${tB.toFixed(2)} s` : '—'}</span><span className="text-[11px] text-sand/55">{oppName}</span></div>
      </div>
    </Card>
  )
}
