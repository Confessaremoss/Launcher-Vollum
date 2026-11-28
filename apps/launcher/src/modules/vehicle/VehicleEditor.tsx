// Carros › Vehicle Editor: lê .yft + .ytd + .meta (ou o .zip do addon), mostra a estrutura real do
// veículo (peças por osso, rodas e vidros detectados) com seleção sincronizada entre 3D e árvore.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { api } from '../../api'
import { btn, segGroup, segItem } from '../../app/buttons'
import { Icon } from '../../app/icons'
import { unzipAny, zip } from '../../animator/export/zip'
import type { AppRoute } from '../../app/moduleRegistry'
import { errorMessage } from '../../messages'
import { StepHeader } from '../../ui'
import { GLASS, WHEEL, loadVehicle, vehicleStore, type LoadStep } from './store'
import { VehicleViewer, type CamView, type ViewMode } from './viewer'

const TABS = [['structure', 'Estrutura'], ['remove', 'Remover'], ['armor', 'Blindagem'], ['optimize', 'Otimizar'], ['export', 'Exportar']] as const
const MODES: Array<[ViewMode, string]> = [['solid', 'Sólido'], ['texture', 'Textura'], ['wire', 'Wireframe'], ['xray', 'X-Ray']]
const CAMS: Array<[CamView, string]> = [['front', 'Frente'], ['back', 'Trás'], ['left', 'Esq.'], ['right', 'Dir.'], ['top', 'Topo'], ['reset', 'Reset']]
const STEPS: Array<[LoadStep, string]> = [['yft', 'Identificando YFT principal'], ['ytd', 'Lendo YTD e metas'], ['preview', 'Montando preview 3D']]
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`

export function VehicleEditor({ onOpen }: { onOpen: (r: AppRoute) => void }) {
  const vehicle = useSyncExternalStore(vehicleStore.subscribe, vehicleStore.get)
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<VehicleViewer | null>(null)
  const [step, setStep] = useState<LoadStep | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [mode, setMode] = useState<ViewMode>('texture')
  const [helpers, setHelpers] = useState({ grid: true, bounds: false, pivots: false })
  const [selected, setSelected] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  // Histórico do que está oculto (Desfazer / Refazer).
  const [history, setHistory] = useState<string[][]>([[]])
  const [at, setAt] = useState(0)
  const hidden = useMemo(() => new Set(history[at] ?? []), [history, at])
  const pending = useRef<string[] | null>(null)
  const setHiddenSet = (next: Set<string>) => { setHistory((h) => [...h.slice(0, at + 1), [...next]]); setAt((a) => a + 1) }

  useEffect(() => {
    if (!host.current) return
    const v = new VehicleViewer(host.current)
    v.onPick = (n) => setSelected(n)
    viewer.current = v
    return () => v.dispose()
  }, [])

  useEffect(() => {
    const v = viewer.current
    if (!v) return
    if (!vehicle) { v.clear(); return }
    let off = false
    void (async () => {
      await v.load(vehicle.glb)
      for (const t of vehicle.textures) {
        if (off || !t.png) continue
        const png = vehicleStore.replaced().get(t.name.toLowerCase()) ?? await api.explorer.readFile(t.png).catch(() => null)
        if (png) await v.setSlotTexture(t.name, png)
      }
    })()
    setSelected(null)
    setHistory([pending.current ?? []])
    pending.current = null
    setAt(0)
    return () => { off = true }
  }, [vehicle])

  useEffect(() => viewer.current?.setMode(mode), [mode])
  useEffect(() => viewer.current?.select(selected), [selected])
  useEffect(() => viewer.current?.setHidden(hidden), [hidden])
  useEffect(() => viewer.current?.setHelpers(helpers), [helpers, hidden, vehicle])

  const open = async (files: FileList | null) => {
    if (!files?.length) return
    setMsg(null)
    // Projeto salvo pelo VELLUM: lê o que estava oculto.
    const zipFile = [...files].find((f) => f.name.toLowerCase().endsWith('.zip'))
    if (zipFile) {
      const entries = await unzipAny(new Uint8Array(await zipFile.arrayBuffer())).catch(() => new Map<string, Uint8Array>())
      const json = [...entries].find(([n]) => n.endsWith('vellum-vehicle.json'))?.[1]
      try { pending.current = json ? (JSON.parse(new TextDecoder().decode(json)) as { hidden?: string[] }).hidden ?? null : null } catch { pending.current = null }
    }
    try { await loadVehicle([...files], setStep) } catch (e) { setMsg(errorMessage(e)) } finally { setStep(null) }
  }

  /** Projeto = arquivos originais + o que está oculto, num .zip (Reabrir lê de volta). */
  const saveProject = async () => {
    if (!vehicle) return
    const files = [vehicle.yft, ...(vehicle.ytd ? [vehicle.ytd] : []), ...vehicle.metas].map((f) => ({ path: `${vehicle.name}/${f.name}`, data: f.data }))
    files.push({ path: `${vehicle.name}/vellum-vehicle.json`, data: new TextEncoder().encode(JSON.stringify({ version: 1, hidden: [...hidden] }, null, 2)) })
    try { setMsg(`Projeto salvo em ${await api.saveExport(`${vehicle.name}_vellum.zip`, zip(files))}`) } catch (e) { setMsg(errorMessage(e)) }
  }

  const parts = vehicle?.parts ?? []
  const bones = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const p of parts) m.set(p.bone || '(sem osso)', [...(m.get(p.bone || '(sem osso)') ?? []), p.name])
    return [...m.entries()]
  }, [parts])
  const shown = bones.filter(([b, list]) => !query || b.toLowerCase().includes(query.toLowerCase()) || list.some((n) => n.toLowerCase().includes(query.toLowerCase())))
  const wheels = [...new Set(parts.filter((p) => WHEEL.test(p.bone)).map((p) => p.bone))]
  const glass = [...new Set(parts.filter((p) => GLASS.test(p.bone)).map((p) => p.bone))]
  const toggle = (names: string[]) => {
    const next = new Set(hidden)
    const all = names.every((n) => next.has(n))
    for (const n of names) { if (all) next.delete(n); else next.add(n) }
    setHiddenSet(next)
  }

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-sand">Vehicle Editor</span>
        {vehicle ? <span className="min-w-0 truncate font-mono text-[11px] tabular-nums text-sand/55" title={vehicle.yft.name}>{vehicle.yft.name} · {parts.length} malhas</span> : null}
        <nav className="ml-auto flex h-full shrink-0" role="tablist">
          {TABS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={k === 'structure'} disabled={k !== 'structure'} title={k === 'structure' ? l : `${l}: em preparação`}
              className={`whitespace-nowrap px-3 text-xs transition-colors ${k === 'structure' ? 'text-sand shadow-[inset_0_-1px_0_#800020]' : 'text-sand/35'}`}>
              {l}{k !== 'structure' ? <span className="ml-1 font-mono text-[10px] text-sand/35">em breve</span> : null}
            </button>
          ))}
        </nav>
      </header>
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[clamp(208px,14vw,288px)] shrink-0 flex-col border-r border-sand/10 bg-ink-900 text-xs">
          <StepHeader n={1} right={<span className="font-mono text-[10px] tabular-nums text-sand/35">{parts.length}</span>}>Hierarquia / objeto</StepHeader>
          <div className="p-2">
            <label className="flex h-7 items-center gap-1.5 rounded-[2px] border border-sand/20 bg-ink-800 px-2 focus-within:border-sand">
              <Icon name="search" className="h-3.5 w-3.5 text-sand/35" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar peça ou osso…" aria-label="Buscar" className="min-w-0 flex-1 bg-transparent text-sand outline-none placeholder:text-sand/35" />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-px border-y border-sand/10 bg-sand/10">
            <div className="bg-ink-900 px-3 py-2"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Rodas detectadas</p><p className="font-mono text-sm tabular-nums text-sand">{wheels.length}</p></div>
            <div className="bg-ink-900 px-3 py-2"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Vidros detectados</p><p className="font-mono text-sm tabular-nums text-sand">{glass.length}</p></div>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto py-1" role="tree">
            {!vehicle ? <li className="px-3 py-2 text-sand/35">Nenhum veículo aberto.</li> : null}
            {shown.map(([bone, list]) => (
              <li key={bone}>
                <div className="group flex h-[30px] items-center gap-1.5 px-3 text-sand/75">
                  <span className={`min-w-0 flex-1 truncate font-mono ${WHEEL.test(bone) || GLASS.test(bone) ? 'text-sand' : ''}`} title={bone}>{bone}</span>
                  <span className="font-mono text-[10px] tabular-nums text-sand/35">{list.length}</span>
                  <button type="button" onClick={() => toggle(list)} title={list.every((n) => hidden.has(n)) ? 'Exibir' : 'Ocultar'} aria-label={`Ocultar ou exibir ${bone}`} className="shrink-0 text-sand/35 hover:text-sand"><Icon name="eye" className="h-3.5 w-3.5" /></button>
                </div>
                {list.map((n) => (
                  <button key={n} type="button" onClick={() => setSelected(n)}
                    className={`flex h-[26px] w-full items-center gap-1.5 pl-6 pr-3 text-left font-mono text-[11px] ${selected === n ? 'bg-wine/[0.18] text-sand shadow-[inset_2px_0_0_#800020]' : hidden.has(n) ? 'text-sand/35 line-through' : 'text-sand/55 hover:text-sand'}`}>
                    <span className="min-w-0 flex-1 truncate" title={n}>{n.split('#')[1] ?? n}</span>
                    <span className="tabular-nums text-sand/35">{parts.find((p) => p.name === n)?.tris ?? 0}△</span>
                  </button>
                ))}
              </li>
            ))}
          </ul>
          {wheels.length ? (
            <div className="border-t border-sand/10">
              <p className="flex h-7 items-center px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Rodas reais</p>
              <div className="flex flex-wrap gap-1 px-3 pb-2">{wheels.map((w) => <span key={w} className="inline-flex h-4 items-center rounded-[2px] border border-sand/20 px-1 font-mono text-[10px] text-sand/75">{w}</span>)}</div>
            </div>
          ) : null}
        </aside>

        <section className="flex min-w-[360px] flex-1 flex-col" aria-label="Preview 3D">
          <div className="flex h-9 shrink-0 items-center gap-2 overflow-hidden border-b border-sand/10 bg-ink-800 px-2 text-xs">
            <div className={segGroup} role="group" aria-label="Modo">{MODES.map(([k, l]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className={segItem(mode === k)}>{l}</button>)}</div>
            <div className={`${segGroup} max-[1440px]:hidden`} role="group" aria-label="Câmera">{CAMS.map(([k, l]) => <button key={k} type="button" onClick={() => viewer.current?.view(k)} className={segItem(false)}>{l}</button>)}</div>
            {(['grid', 'bounds', 'pivots'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={helpers[k]} onClick={() => setHelpers((h) => ({ ...h, [k]: !h[k] }))} className={btn(helpers[k] ? 'active' : 'secondary')}>{k === 'grid' ? 'Grid' : k === 'bounds' ? 'Bounds' : 'Pivôs'}</button>
            ))}
            <span className="min-w-0 flex-1" />
            <button type="button" disabled={!vehicle} onClick={() => onOpen('livery')} className={btn('accent')}><Icon name="texture" className="h-3.5 w-3.5" />Abrir Texture Studio (Livery & UV)</button>
          </div>
          <div className="relative min-h-0 flex-1">
            <div ref={host} className="absolute inset-0 bg-vp" />
            {!vehicle ? (
              <div className="absolute inset-0 grid place-items-center">
                <div className="flex w-[min(420px,90%)] flex-col items-center gap-3 border border-dashed border-sand/20 bg-ink-900 p-6 text-center text-xs text-sand/55">
                  <p className="text-sm font-semibold text-sand">Carregue um veículo</p>
                  <p>.yft + .ytd (os .meta são opcionais), a pasta do resource ou o .zip do addon.</p>
                  {step ? (
                    <ol className="flex w-full flex-col gap-1 text-left font-mono text-[11px]">
                      {STEPS.map(([k, l], i) => {
                        const cur = STEPS.findIndex(([s]) => s === step)
                        return <li key={k} className={i < cur ? 'text-sand/55' : i === cur ? 'text-sand' : 'text-sand/35'}>{i < cur ? '✓' : i === cur ? '›' : '·'} {l}</li>
                      })}
                    </ol>
                  ) : (
                    <div className="flex flex-wrap justify-center gap-2">
                      <label className={`${btn('primary', 'lg')} cursor-pointer`}>
                        <Icon name="upload" className="h-3.5 w-3.5" />Arquivos ou .zip
                        <input type="file" multiple accept=".yft,.ytd,.meta,.zip" className="hidden" onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
                      </label>
                      <label className={`${btn('secondary', 'lg')} cursor-pointer`} title="Pasta do resource (lê todas as subpastas: stream/, data/...)">
                      <Icon name="folder" className="h-3.5 w-3.5" />Pasta
                      <input type="file" multiple className="hidden" {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
                    </label>
                    </div>
                  )}
                </div>
              </div>
            ) : step ? <span className="absolute right-3 top-3 border border-sand/10 bg-ink-900 px-2 py-1 font-mono text-[11px] text-sand/75">{STEPS.find(([s]) => s === step)?.[1]}…</span> : null}
          </div>
        </section>

        <aside className="flex w-[clamp(260px,19vw,340px)] shrink-0 flex-col border-l border-sand/10 bg-ink-900 text-xs max-[1240px]:w-[260px]">
          <div className="flex flex-col gap-2 border-b border-sand/10 p-3">
            <div className="flex gap-1">
              <label className={`${btn('primary')} min-w-0 flex-1 cursor-pointer`}>
                {vehicle ? 'Trocar veículo' : 'Carregar veículo'}
                <input type="file" multiple accept=".yft,.ytd,.meta,.zip" className="hidden" onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
              </label>
              <label className={`${btn()} cursor-pointer`} title="Pasta do resource (lê todas as subpastas: stream/, data/...)">
                      <Icon name="folder" className="h-3.5 w-3.5" />Pasta
                      <input type="file" multiple className="hidden" {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
                    </label>
            </div>
            <div className="grid grid-cols-3 gap-px border border-sand/10 bg-sand/10">
              {([['Peças', String(parts.length)], ['Texturas', String(vehicle?.textures.length ?? 0)], ['Pacote', vehicle ? mb(vehicle.size) : '—']] as const).map(([l, v]) => (
                <div key={l} className="bg-ink-900 px-2 py-1.5"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{l}</p><p className="truncate font-mono text-sm tabular-nums text-sand">{v}</p></div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button type="button" className={btn()} disabled={at === 0} onClick={() => setAt((a) => Math.max(0, a - 1))}>Desfazer</button>
              <button type="button" className={btn()} disabled={at >= history.length - 1} onClick={() => setAt((a) => Math.min(history.length - 1, a + 1))}>Refazer</button>
              <button type="button" className={btn()} disabled={!vehicle} onClick={() => void saveProject()}>Salvar projeto</button>
              <label className={`${btn()} cursor-pointer`} title="Abre um projeto salvo (.zip)">
                Reabrir
                <input type="file" accept=".zip" className="hidden" onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
              </label>
            </div>
          </div>
          <div className="flex h-7 items-center border-b border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Peça selecionada</div>
          {selected ? (() => {
            const p = parts.find((x) => x.name === selected)
            return (
              <dl className="grid grid-cols-[minmax(72px,40%)_minmax(0,1fr)] gap-x-2 gap-y-1.5 p-3">
                <dt className="text-sand/55">Malha</dt><dd className="truncate font-mono text-sand" title={selected}>{selected}</dd>
                <dt className="text-sand/55">Osso</dt><dd className="truncate font-mono text-sand">{p?.bone || '—'}</dd>
                <dt className="text-sand/55">Triângulos</dt><dd className="font-mono tabular-nums text-sand">{p?.tris ?? 0}</dd>
                <dt className="text-sand/55">Texturas</dt><dd className="flex flex-wrap gap-1">{p?.textures.length ? p.textures.map((t) => <span key={t} className="inline-flex h-4 max-w-full items-center truncate rounded-[2px] border border-sand/20 px-1 font-mono text-[10px] text-sand/75" title={t}>{t}</span>) : <span className="text-sand/35">—</span>}</dd>
                <dd className="col-span-2 pt-1"><button type="button" className={`${btn()} w-full`} onClick={() => toggle([selected])}>{hidden.has(selected) ? 'Exibir peça' : 'Ocultar peça'}</button></dd>
              </dl>
            )
          })() : <p className="p-3 text-sand/35">Clique numa peça no 3D ou na hierarquia.</p>}
          {vehicle?.metas.length ? (
            <>
              <div className="flex h-7 items-center border-y border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Metas</div>
              <ul className="p-3">{vehicle.metas.map((m) => <li key={m.name} className="truncate font-mono text-[11px] text-sand/75" title={m.name}>{m.name}</li>)}</ul>
            </>
          ) : null}
        </aside>
      </div>
    </div>
  )
}
