// Carros › Vehicle Editor: lê .yft + .ytd + .meta (ou o .zip do addon), mostra a estrutura real do
// veículo (peças por osso, rodas e vidros detectados) com seleção sincronizada entre 3D e árvore.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { api, canExport } from '../../api'
import { btn, segGroup, segItem } from '../../app/buttons'
import { Icon } from '../../app/icons'
import { unzipAny, zip } from '../../animator/export/zip'
import type { AppRoute } from '../../app/moduleRegistry'
import { errorMessage } from '../../messages'
import { StepHeader } from '../../ui'
import { GLASS, WHEEL, isGlassPart, isWheelPart, loadVehicle, vehicleStore, viewTexturePng, type LoadStep } from './store'
import type { VehicleInfo } from '../../api'
import { FULL_ARMOR, buildPack, materialFor, needsPro } from './packer'
import { windowIndex } from './armorScript'
import { VehicleViewer, type CamView, type ViewMode } from './viewer'
import { CostTag, isPro, ShieldToggle, useTokens } from '../../app/plan'
import { tr } from '../../i18n'

type Tab = 'structure' | 'remove' | 'armor' | 'export'
// Otimizar fica fora até existir implementação real (sem botão morto).
const TABS: Array<[Tab, string]> = [['structure', 'Estrutura'], ['remove', 'Remover'], ['armor', 'Blindagem'], ['export', 'Exportar']]
/** Material físico do vidro (materials.dat): 120 fraco, 121 médio, 122 forte, 123 à prova de bala. */
/**
 * Nível de blindagem por vidro: 0 = original (120), 16 = vidro forte nativo (122), FULL = 123 sem
 * limite; qualquer outro número de tiros = 123 no .yft + contador no script FiveM do pacote.
 */
const FULL = FULL_ARMOR
const ARMOR: Array<[string, number, string]> = [
  ['Original', 0, tr('Vidro quebrável padrão (120)')], ['16 tiros', 16, tr('Vidro forte nativo (122)')], ['32 tiros', 32, tr('123 + contador do script')],
  ['64 tiros', 64, tr('123 + contador do script')], ['96 tiros', 96, tr('123 + contador do script')], ['128 tiros', 128, tr('123 + contador do script')],
  [tr('Full blindado'), FULL, tr('À prova de bala (123)')],
]
const levelLabel = (level: number) => (level === 0 ? 'original' : level === FULL ? 'full' : `${level} tiros`)
const MAT_NAME: Record<number, string> = { 120: 'fraco', 121: 'médio', 122: 'forte', 123: 'à prova de bala' }
const MODES: Array<[ViewMode, string]> = [['solid', 'Sólido'], ['texture', 'Textura'], ['wire', 'Wireframe'], ['xray', 'X-Ray']]
const CAMS: Array<[CamView, string]> = [['front', 'Frente'], ['back', 'Trás'], ['left', 'Esq.'], ['right', 'Dir.'], ['top', 'Topo'], ['reset', 'Reset']]
const STEPS: Array<[LoadStep, string]> = [['yft', 'Identificando YFT principal'], ['ytd', 'Lendo YTD e metas'], ['preview', 'Montando preview 3D']]
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`

export function VehicleEditor({ onOpen }: { onOpen: (r: AppRoute) => void }) {
  const vehicle = useSyncExternalStore(vehicleStore.subscribe, vehicleStore.get)
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<VehicleViewer | null>(null)
  const pickRef = useRef<(n: string | null) => void>(() => {})
  const isolateRef = useRef<() => void>(() => {})
  const showAllRef = useRef<() => void>(() => {})
  const [step, setStep] = useState<LoadStep | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [texReport, setTexReport] = useState<string | null>(null)
  const [texDetail, setTexDetail] = useState(false)
  const [mode, setMode] = useState<ViewMode>('texture')
  const [helpers, setHelpers] = useState({ grid: true, bounds: false, pivots: false })
  const [selected, setSelected] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  // Histórico do que está oculto (Desfazer / Refazer).
  const [history, setHistory] = useState<string[][]>([[]])
  const [at, setAt] = useState(0)
  const hidden = useMemo(() => new Set(history[at] ?? []), [history, at])
  const pending = useRef<string[] | null>(null)
  const [tab, setTab] = useState<Tab>('structure')
  const [removeMode, setRemoveMode] = useState<'logo' | 'part'>('logo')
  const [marked, setMarked] = useState<Set<string>>(new Set())
  const [info, setInfo] = useState<VehicleInfo | null>(null)
  const [glassSel, setGlassSel] = useState<Set<number>>(new Set())
  const [manualGlass, setManualGlass] = useState(false)
  const pro = isPro(useTokens())
  const [armor, setArmor] = useState<Map<number, number>>(new Map())
  const [exporting, setExporting] = useState(false)
  const [fine, setFine] = useState(48)
  /** Nível escolhido para os vidros selecionados; só vale depois de "Aplicar". */
  const [pendingLevel, setPendingLevel] = useState<number | null>(null)
  const setHiddenSet = (next: Set<string>) => { setHistory((h) => [...h.slice(0, at + 1), [...next]]); setAt((a) => a + 1) }

  useEffect(() => {
    if (!host.current) return
    const v = new VehicleViewer(host.current)
    v.onPick = (n) => pickRef.current(n)
    viewer.current = v
    return () => v.dispose()
  }, [])

  useEffect(() => {
    const v = viewer.current
    if (!v) return
    if (!vehicle) { v.clear(); return }
    let off = false
    setTexReport(null)
    void (async () => {
      await v.load(vehicle.glb)
      let failed = 0
      for (const t of vehicle.view) {
        if (off) return
        const png = await viewTexturePng(vehicle, t)
        if (!png) { failed++; continue }
        const alpha = v.needsAlpha(t.name) ? await viewTexturePng(vehicle, t, true) : null
        await v.setSlotTexture(t.name, png, alpha)
      }
      if (off) return
      const c = v.texturedCount()
      console.info(`[VELLUM][texturas] 3D: ${c.textured}/${c.meshes} malhas com textura; ${failed} textura(s) não decodificada(s)`)
      setTexReport(`${vehicle.texLog[vehicle.texLog.length - 1] ?? ''}${failed ? ` · ${failed} textura(s) não decodificada(s)` : ''}`)
    })()
    setSelected(null)
    setMarked(new Set())
    setArmor(new Map())
    setGlassSel(new Set())
    setInfo(null)
    void api.cw.vehicleInfo(vehicle.yft.data).then((i) => { if (!off) setInfo(i) }).catch((e) => { if (!off) setMsg(errorMessage(e)) })
    setHistory([pending.current ?? []])
    pending.current = null
    setAt(0)
    return () => { off = true }
  }, [vehicle])

  useEffect(() => viewer.current?.setMode(mode), [mode])
  useEffect(() => viewer.current?.select(selected), [selected])
  useEffect(() => viewer.current?.setHidden(hidden), [hidden])
  useEffect(() => viewer.current?.setMarked(marked), [marked])
  // F foca a peça selecionada.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || (e.target as HTMLElement)?.matches?.('input,textarea,select')) return
      const k = e.key.toLowerCase()
      if (k === 'f' && selected) viewer.current?.focus(selected)
      if (k === 'i' && selected) isolateRef.current()
      if (k === 'escape') showAllRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected])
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
    // Todos os arquivos do carro (antes: sem _hi.yft, +hi.ytd e os outros .ytd, que sumiam ao reabrir).
    const files = [vehicle.yft, ...(vehicle.hi ? [vehicle.hi] : []), ...(vehicle.ytd ? [vehicle.ytd] : []), ...vehicle.extras, ...vehicle.metas].map((f) => ({ path: `${vehicle.name}/${f.name}`, data: f.data }))
    files.push({ path: `${vehicle.name}/vellum-vehicle.json`, data: new TextEncoder().encode(JSON.stringify({ version: 1, hidden: [...hidden] }, null, 2)) })
    try { setMsg(`Projeto salvo em ${await api.saveExport(`${vehicle.name}_vellum.zip`, zip(files), 'project')}`) } catch (e) { setMsg(errorMessage(e)) }
  }

  const parts = vehicle?.parts ?? []
  const bones = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const p of parts) m.set(p.bone || '(sem osso)', [...(m.get(p.bone || '(sem osso)') ?? []), p.name])
    return [...m.entries()]
  }, [parts])
  const shown = bones.filter(([b, list]) => !query || b.toLowerCase().includes(query.toLowerCase()) || list.some((n) => n.toLowerCase().includes(query.toLowerCase())))
  // Rodas e vidros: pelo osso do GTA ou, em modelos com tudo no chassis, pela textura/nome da malha.
  const wheelParts = parts.filter(isWheelPart)
  const glassParts = parts.filter(isGlassPart)
  const wheels = [...new Set(wheelParts.map((p) => (WHEEL.test(p.bone) ? p.bone : p.name)))]
  const glass = [...new Set(glassParts.map((p) => (GLASS.test(p.bone) ? p.bone : p.name)))]
  const noBone = parts.filter((p) => !p.bone).length
  /** Peça inteira = todas as malhas do mesmo osso. */
  const group = (n: string) => removeMode === 'part' ? parts.filter((p) => p.bone === parts.find((x) => x.name === n)?.bone).map((p) => p.name) : [n]
  const mark = (n: string) => setMarked((m) => {
    const next = new Set(m)
    const g = group(n)
    const on = g.every((x) => next.has(x))
    for (const x of g) { if (on) next.delete(x); else next.add(x) }
    return next
  })
  pickRef.current = (n) => { setSelected(n); if (n && tab === 'remove') mark(n) }
  /** Esconde tudo menos `names` e enquadra a câmera neles. */
  const isolateNames = (names: string[]) => {
    if (!names.length) return
    const keep = new Set(names)
    setHiddenSet(new Set(parts.map((p) => p.name).filter((n) => !keep.has(n))))
    requestAnimationFrame(() => viewer.current?.focusMany(names))
  }
  const boneOf = (n: string) => parts.find((p) => p.name === n)?.bone
  const isolate = () => { if (selected) isolateNames([selected]) }
  const isolatePart = () => { if (selected) isolateNames(parts.filter((p) => p.bone === boneOf(selected)).map((p) => p.name)) }
  const showAll = () => { if (hidden.size) setHiddenSet(new Set()) }
  const isolated = hidden.size > 0

  isolateRef.current = () => isolate()
  showAllRef.current = () => showAll()
  const glassRows = (info?.physics ?? []).filter((p) => p.bound !== 'nenhum')
  // Ossos de vidro achados pela malha (exceto ossos genéricos, que levariam a carroceria junto).
  const glassBones = new Set(glassParts.map((p) => p.bone).filter((b) => b && !/^(chassis|bodyshell|chassis_dummy)$/i.test(b)))
  const isGlassRow = (bone: string) => GLASS.test(bone) || glassBones.has(bone)
  // Seleção manual: clique numa malha no viewport marca/desmarca o vidro do mesmo osso.
  useEffect(() => {
    if (!manualGlass || !selected) return
    const bone = parts.find((p) => p.name === selected)?.bone
    const row = glassRows.find((g) => g.bone === bone)
    if (row) setGlassSel((sel) => { const x = new Set(sel); if (x.has(row.child)) x.delete(row.child); else x.add(row.child); return x })
  }, [selected]) // eslint-disable-line react-hooks/exhaustive-deps
  const autoGlass = () => setGlassSel(new Set(glassRows.filter((p) => isGlassRow(p.bone)).map((p) => p.child)))
  /** Aplica o nível escolhido nos vidros selecionados (Original = tira a blindagem). Vai para o pacote exportado. */
  const applyArmor = () => {
    if (pendingLevel === null || !glassSel.size) return
    if (materialFor(pendingLevel) === 123 && !pro) { window.dispatchEvent(new CustomEvent('vellum:upgrade', { detail: 'recurso_pro' })); return }
    // Nível finito (17–128 tiros) só vale em vidro com contador no jogo; sem ele o 123 viraria full.
    const finite = pendingLevel !== 0 && pendingLevel !== 16 && pendingLevel !== FULL
    const noCounter = finite ? glassRows.filter((g) => glassSel.has(g.child) && windowIndex(g.bone) === undefined) : []
    const skip = new Set(noCounter.map((g) => g.child))
    const applied = [...glassSel].filter((c) => !skip.has(c))
    setArmor((a) => {
      const next = new Map(a)
      for (const c of applied) { if (pendingLevel === 0) next.delete(c); else next.set(c, pendingLevel) }
      return next
    })
    setMsg(`Blindagem aplicada: ${levelLabel(pendingLevel)} em ${applied.length} vidro(s). Vai no pacote ao exportar.${noCounter.length ? ` Não aplicada em ${noCounter.map((g) => g.bone).join(', ')}: o jogo não tem contador de tiros nesse vidro (use 16 ou Full).` : ''}`)
  }
  const finiteWithoutCounter = [...armor].filter(([child, level]) => level !== 0 && level !== 16 && level !== FULL && windowIndex(glassRows.find((g) => g.child === child)?.bone ?? '') === undefined)

  // As edições vão para o store: a aba Handling e o Texture Studio exportam o mesmo pacote.
  useEffect(() => {
    vehicleStore.setEdits({ marked: [...marked], armor: [...armor].map(([child, level]) => ({ child, level, bone: glassRows.find((g) => g.child === child)?.bone ?? '' })) })
  }, [marked, armor, info]) // eslint-disable-line react-hooks/exhaustive-deps

  const exportVehicle = async () => {
    if (!vehicle) return
    // FREE: só o .yft principal (sem blindagem 32+ nem _hi.yft); com essas edições a ação é PRO.
    const action = needsPro(vehicle, vehicleStore.edits()) && (pro || vehicleStore.edits().armor.some((a) => materialFor(a.level) === 123)) ? 'vehicle_pro' : 'vehicle'
    if (!(await canExport(action))) return
    setExporting(true)
    setMsg(null)
    try {
      const pack = await buildPack(vehicle, vehicleStore.edits(), vehicleStore.handling(), vehicleStore.replaced(), pro)
      setMsg(`Pacote FiveM salvo em ${await api.saveExport(`${vehicle.name}_vellum.zip`, pack, action)}`)
    } catch (e) { setMsg(errorMessage(e)) } finally { setExporting(false) }
  }

  const toggle = (names: string[]) => {
    const next = new Set(hidden)
    const all = names.every((n) => next.has(n))
    for (const n of names) { if (all) next.delete(n); else next.add(n) }
    setHiddenSet(next)
  }

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-sand">{tr('Vehicle Editor')}</span>
        {vehicle ? <span className="min-w-0 truncate font-mono text-[11px] tabular-nums text-sand/55" title={vehicle.yft.name}>{vehicle.yft.name} · {parts.length} malhas</span> : null}
        <nav className="ml-auto flex h-full shrink-0" role="tablist">
          {TABS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} disabled={!vehicle} onClick={() => setTab(k)} title={l}
              className={`whitespace-nowrap px-3 text-xs transition-colors disabled:text-sand/35 ${tab === k ? 'text-sand shadow-[inset_0_-1px_0_#FFFFFF]' : 'text-sand/55 hover:text-sand'}`}>
              {l}
            </button>
          ))}
        </nav>
      </header>
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[clamp(208px,14vw,288px)] shrink-0 flex-col border-r border-sand/10 bg-ink-900 text-xs">
          <StepHeader n={1} right={<span className="font-mono text-[10px] tabular-nums text-sand/35">{parts.length}</span>}>{tr('Hierarquia / objeto')}</StepHeader>
          <div className="p-2">
            <label className="flex h-7 items-center gap-1.5 vl-cut-sm border border-sand/20 bg-ink-800 px-2 focus-within:border-sand">
              <Icon name="search" className="h-3.5 w-3.5 text-sand/35" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr('Buscar peça ou osso…')} aria-label={tr('Buscar')} className="min-w-0 flex-1 bg-transparent text-sand outline-none placeholder:text-sand/35" />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-px border-y border-sand/10 bg-sand/10">
            <div className="bg-ink-900 px-3 py-2"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Rodas detectadas')}</p><p className="font-mono text-sm tabular-nums text-sand">{wheels.length}</p></div>
            <div className="bg-ink-900 px-3 py-2"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Vidros detectados')}</p><p className="font-mono text-sm tabular-nums text-sand">{glass.length}</p></div>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto py-1" role="tree">
            {!vehicle ? <li className="px-3 py-2 text-sand/35">{tr('Nenhum veículo aberto.')}</li> : null}
            {shown.map(([bone, list]) => (
              <li key={bone}>
                <div className="group flex h-[30px] items-center gap-1.5 px-3 text-sand/75">
                  <button type="button" onDoubleClick={() => isolateNames(list)} onClick={() => viewer.current?.focusMany(list)} title={`${bone}: clique foca, duplo clique isola`}
                    className={`min-w-0 flex-1 truncate text-left font-mono ${WHEEL.test(bone) || GLASS.test(bone) ? 'text-sand' : ''}`}>{bone}</button>
                  <span className="font-mono text-[10px] tabular-nums text-sand/35">{list.length}</span>
                  <button type="button" onClick={() => toggle(list)} title={list.every((n) => hidden.has(n)) ? tr('Exibir') : tr('Ocultar')} aria-label={`Ocultar ou exibir ${bone}`} className="shrink-0 text-sand/35 hover:text-sand"><Icon name="eye" className="h-3.5 w-3.5" /></button>
                </div>
                {list.map((n) => (
                  <button key={n} type="button" onClick={() => pickRef.current(n)} onDoubleClick={() => viewer.current?.focus(n)}
                    className={`flex h-[26px] w-full items-center gap-1.5 pl-6 pr-3 text-left font-mono text-[11px] ${selected === n ? 'bg-wine/[0.18] text-sand shadow-[inset_2px_0_0_#FFFFFF]' : marked.has(n) ? 'text-sand' : hidden.has(n) ? 'text-sand/35 line-through' : 'text-sand/55 hover:text-sand'}`}>
                    {marked.has(n) ? <span aria-label={tr('marcada para remoção')} className="size-1.5 shrink-0 bg-wine" /> : null}
                    <span className="min-w-0 flex-1 truncate" title={n}>{n.split('#')[1] ?? n}</span>
                    <span className="tabular-nums text-sand/35">{parts.find((p) => p.name === n)?.tris ?? 0}△</span>
                  </button>
                ))}
              </li>
            ))}
          </ul>
          {wheels.length ? (
            <div className="border-t border-sand/10">
              <p className="flex h-7 items-center px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Rodas reais')}</p>
              <div className="flex flex-wrap gap-1 px-3 pb-2">{wheels.map((w) => <span key={w} className="inline-flex h-4 items-center vl-cut-sm border border-sand/20 px-1 font-mono text-[10px] text-sand/75">{w}</span>)}</div>
            </div>
          ) : null}
        </aside>

        <section className="flex min-w-[360px] flex-1 flex-col" aria-label={tr('Preview 3D')}>
          <div className="flex h-9 shrink-0 items-center gap-2 overflow-hidden border-b border-sand/10 bg-ink-800 px-2 text-xs">
            <div className={segGroup} role="group" aria-label={tr('Modo')}>{MODES.map(([k, l]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className={segItem(mode === k)}>{l}</button>)}</div>
            <div className={`${segGroup} max-[1440px]:hidden`} role="group" aria-label={tr('Câmera')}>{CAMS.map(([k, l]) => <button key={k} type="button" onClick={() => viewer.current?.view(k)} className={segItem(false)}>{l}</button>)}</div>
            {(['grid', 'bounds', 'pivots'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={helpers[k]} onClick={() => setHelpers((h) => ({ ...h, [k]: !h[k] }))} className={btn(helpers[k] ? 'active' : 'secondary')}>{k === 'grid' ? tr('Grid') : k === 'bounds' ? 'Bounds' : 'Pivôs'}</button>
            ))}
            <span className="min-w-0 flex-1" />
            <button type="button" className={btn()} disabled={!selected} onClick={isolatePart} title={tr('Mostra só a peça selecionada (todas as malhas do osso) e enquadra · I')}>{tr('Isolar peça')}</button>
            <button type="button" className={btn()} disabled={!selected} onClick={() => selected && viewer.current?.focus(selected)} title={tr('Enquadra a malha selecionada · F')}>{tr('Focar')}</button>
            <button type="button" className={btn(isolated ? 'active' : 'secondary')} disabled={!hidden.size} onClick={showAll} title={tr('Mostra todas as peças de novo · Esc')}>{tr('Mostrar tudo')}</button>
            <button type="button" disabled={!vehicle} onClick={() => onOpen('livery')} className={btn('accent')}><Icon name="texture" className="h-3.5 w-3.5" />{tr('Abrir Texture Studio (Livery & UV)')}</button>
          </div>
          <div className="relative min-h-0 flex-1">
            <div ref={host} className="absolute inset-0 bg-vp" />
            {!vehicle ? (
              <div className="absolute inset-0 grid place-items-center">
                <div className="flex w-[min(420px,90%)] flex-col items-center gap-3 border border-dashed border-sand/20 bg-ink-900 p-6 text-center text-xs text-sand/55">
                  <p className="text-sm font-semibold text-sand">{tr('Carregue um veículo')}</p>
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
                        <Icon name="upload" className="h-3.5 w-3.5" />{tr('Arquivos ou .zip')}<input type="file" multiple accept=".yft,.ytd,.meta,.zip" className="hidden" onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
                      </label>
                      <label className={`${btn('secondary', 'lg')} cursor-pointer`} title={tr('Pasta do resource (lê todas as subpastas: stream/, data/...)')}>
                      <Icon name="folder" className="h-3.5 w-3.5" />{tr('Pasta')}<input type="file" multiple className="hidden" {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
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
                {vehicle ? tr('Trocar veículo') : tr('Carregar veículo')}
                <input type="file" multiple accept=".yft,.ytd,.meta,.zip" className="hidden" onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
              </label>
              <label className={`${btn()} cursor-pointer`} title={tr('Pasta do resource (lê todas as subpastas: stream/, data/...)')}>
                      <Icon name="folder" className="h-3.5 w-3.5" />{tr('Pasta')}<input type="file" multiple className="hidden" {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
                    </label>
            </div>
            <div className="grid grid-cols-3 gap-px border border-sand/10 bg-sand/10">
              {([['Peças', String(parts.length)], ['Texturas', String(vehicle?.view.length ?? 0)], ['Pacote', vehicle ? mb(vehicle.size) : '—']] as const).map(([l, v]) => (
                <div key={l} className="bg-ink-900 px-2 py-1.5"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{l}</p><p className="truncate font-mono text-sm tabular-nums text-sand">{v}</p></div>
              ))}
            </div>
            {vehicle && texReport ? (
              <div className="vl-cut border border-line bg-ink-800 px-2 py-1.5 text-[11px] leading-snug text-mute">
                <p className="break-words"><span className="font-mono uppercase tracking-[0.12em] text-sand/70">{tr('Texturas ·')}{' '}</span>{texReport}</p>
                <button type="button" className="mt-1 text-[10px] text-sand/60 underline-offset-2 hover:text-sand hover:underline" onClick={() => setTexDetail((d) => !d)}>{texDetail ? tr('ocultar diagnóstico') : tr('ver diagnóstico')}</button>
                {texDetail ? <ul className="mt-1 max-h-40 overflow-y-auto font-mono text-[10px] text-sand/60">{vehicle.texLog.map((l, i) => <li key={i} className="break-words">{l}</li>)}</ul> : null}
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-1">
              <button type="button" className={btn()} disabled={at === 0} onClick={() => setAt((a) => Math.max(0, a - 1))}>{tr('Desfazer')}</button>
              <button type="button" className={btn()} disabled={at >= history.length - 1} onClick={() => setAt((a) => Math.min(history.length - 1, a + 1))}>{tr('Refazer')}</button>
              <button type="button" className={btn()} disabled={!vehicle} onClick={() => void saveProject()}>{tr('Salvar projeto')}</button>
              <label className={`${btn()} cursor-pointer`} title={tr('Abre um projeto salvo (.zip)')}>
                {tr('Reabrir')}<input type="file" accept=".zip" className="hidden" onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
              </label>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
          {tab === 'structure' ? (
            <>
          <div className="flex h-7 items-center border-b border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Peça selecionada')}</div>
          {selected ? (() => {
            const p = parts.find((x) => x.name === selected)
            return (
              <dl className="grid grid-cols-[minmax(72px,40%)_minmax(0,1fr)] gap-x-2 gap-y-1.5 p-3">
                <dt className="text-sand/55">{tr('Malha')}</dt><dd className="truncate font-mono text-sand" title={selected}>{selected}</dd>
                <dt className="text-sand/55">{tr('Osso')}</dt><dd className="truncate font-mono text-sand">{p?.bone || '—'}</dd>
                <dt className="text-sand/55">{tr('Triângulos')}</dt><dd className="font-mono tabular-nums text-sand">{p?.tris ?? 0}</dd>
                <dt className="text-sand/55">{tr('Texturas')}</dt><dd className="flex flex-wrap gap-1">{p?.textures.length ? p.textures.map((t) => <span key={t} className="inline-flex h-4 max-w-full items-center truncate vl-cut-sm border border-sand/20 px-1 font-mono text-[10px] text-sand/75" title={t}>{t}</span>) : <span className="text-sand/35">—</span>}</dd>
                <dt className="text-sand/55">{tr('Tipo')}</dt><dd className="font-mono text-sand">{p && isGlassPart(p) ? 'vidro' : p && isWheelPart(p) ? 'roda' : 'carroceria/peça'}</dd>
                <dd className="col-span-2 grid grid-cols-2 gap-1 pt-1">
                  <button type="button" className={btn()} onClick={() => toggle([selected])}>{hidden.has(selected) ? tr('Exibir') : tr('Ocultar')}</button>
                  <button type="button" className={btn()} onClick={() => viewer.current?.focus(selected)} title={tr('Focar (F)')}>{tr('Focar')}</button>
                  <button type="button" className={btn()} onClick={isolate} title={tr('Só esta malha')}>{tr('Isolar malha')}</button>
                  <button type="button" className={btn()} onClick={isolatePart} title={tr('Todas as malhas do osso (I)')}>{tr('Isolar peça')}</button>
                  <button type="button" className={`${btn()} col-span-2`} disabled={!hidden.size} onClick={showAll} title={tr('Esc')}>{tr('Mostrar tudo')}</button>
                </dd>
              </dl>
            )
          })() : <p className="p-3 text-sand/35">{tr('Clique numa peça no 3D ou na hierarquia.')}</p>}
              {info ? (
                <>
                  <div className="flex h-7 shrink-0 items-center border-b border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('LODs do .yft')}</div>
                  <ul className="p-3 font-mono text-[11px] tabular-nums text-sand/75">{info.lods.map((l) => <li key={`${l.drawable}${l.lod}`} className="flex justify-between"><span>{l.drawable ? `extra ${l.drawable} · ` : ''}{l.lod}</span><span>{l.models} {' '}{tr('modelos ·')}{' '}{l.geometries} geometrias</span></li>)}</ul>
                </>
              ) : null}
            </>
          ) : null}
          {tab === 'remove' ? (
            <>
              <div className="flex h-7 shrink-0 items-center border-b border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Remover peças / logos')}</div>
              <div className="flex flex-col gap-2 p-3">
                <div className={segGroup} role="group" aria-label={tr('O que marcar')}>
                  <button type="button" aria-pressed={removeMode === 'logo'} onClick={() => setRemoveMode('logo')} className={segItem(removeMode === 'logo')}>{tr('Logo / Badge')}</button>
                  <button type="button" aria-pressed={removeMode === 'part'} onClick={() => setRemoveMode('part')} className={segItem(removeMode === 'part')}>{tr('Peça inteira')}</button>
                </div>
                <p className="text-[11px] leading-snug text-sand/55">{tr('Clique no 3D ou na lista para marcar. Na exportação a geometria sai do High e as equivalentes (mesmo osso, shader e texturas, mesma posição) saem do Med, Low e VLow.')}</p>
                <p className="font-mono text-[11px] tabular-nums text-sand">{marked.size} {' '}{tr('marcada(s)')}</p>
                <ul className="flex max-h-48 flex-col overflow-y-auto">{[...marked].map((n) => <li key={n} className="flex h-6 items-center gap-1.5 font-mono text-[11px] text-sand/75"><span className="size-1.5 shrink-0 bg-wine" /><span className="min-w-0 flex-1 truncate" title={n}>{n}</span><button type="button" className="text-sand/35 hover:text-sand" onClick={() => setMarked((m) => { const x = new Set(m); x.delete(n); return x })} aria-label={`Desmarcar ${n}`}>×</button></li>)}</ul>
                <button type="button" className={btn()} disabled={!marked.size} onClick={() => setMarked(new Set())}>{tr('Limpar marcações')}</button>
              </div>
            </>
          ) : null}
          {tab === 'armor' ? (
            <>
              <div className="flex h-7 shrink-0 items-center border-b border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Armor editor · vidros')}</div>
              <div className="flex flex-col gap-2 p-3">
                {!info ? <p className="text-sand/35">{tr('Lendo a física do .yft…')}</p> : null}
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" className={`${btn()} col-span-2 h-7 shrink-0 whitespace-nowrap px-2.5 text-xs`} disabled={!glassRows.length} onClick={autoGlass} title={tr('Seleciona os vidros (window_*, windscreen*) pela física do .yft')}>{tr('Detectar + selecionar')}</button>
                  <button type="button" className={`${btn()} h-7 whitespace-nowrap px-2.5 text-xs`} disabled={!glassSel.size} onClick={() => setGlassSel(new Set())} title={tr('Limpa a seleção de vidros')}>{tr('Desmarcar')}</button>
                  <button type="button" className={`${btn()} h-7 whitespace-nowrap px-2.5 text-xs`} disabled={!glassSel.size} onClick={() => setHiddenSet(new Set(parts.filter((p) => !glassRows.some((g) => glassSel.has(g.child) && g.bone === p.bone)).map((p) => p.name)))} title={tr('Esconde tudo menos os vidros selecionados')}>{tr('Isolar')}</button>
                  <button type="button" aria-pressed={manualGlass} className={`${btn(manualGlass ? 'active' : 'secondary')} col-span-2 h-7 whitespace-nowrap px-2.5 text-xs`} disabled={!glassRows.length} onClick={() => setManualGlass((m) => !m)} title={tr('Clique num vidro no viewport para marcar/desmarcar')}>{tr('Seleção manual')}{manualGlass ? tr(' · ativa') : ''}</button>
                </div>
                <ul className="flex max-h-56 flex-col overflow-y-auto border border-sand/10">
                  {glassRows.map((g) => (
                    <li key={g.child}>
                      <label className={`flex h-[30px] cursor-pointer items-center gap-2 px-2 ${glassSel.has(g.child) ? 'bg-wine/[0.18] text-sand shadow-[inset_2px_0_0_#FFFFFF]' : 'text-sand/75 hover:bg-sand/5'}`}>
                        <input type="checkbox" checked={glassSel.has(g.child)} onChange={() => setGlassSel((s) => { const x = new Set(s); if (x.has(g.child)) x.delete(g.child); else x.add(g.child); return x })} className="accent-sand" />
                        <span className={`min-w-0 flex-1 truncate font-mono text-[11px] ${isGlassRow(g.bone) ? 'text-sand' : ''}`} title={`${g.bone} · ${g.bound}`}>{g.bone}</span>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-sand/55">{armor.has(g.child) ? `→ ${levelLabel(armor.get(g.child)!)}` : g.materials.join(',') || '—'}</span>
                      </label>
                    </li>
                  ))}
                  {info && !glassRows.length ? <li className="px-2 py-2 text-sand/35">{tr('Sem colisões editáveis neste .yft.')}</li> : null}
                </ul>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('1 · Escolha o nível')}</p>
                <div className="grid grid-cols-2 gap-1">
                  {ARMOR.map(([l, level, hint]) => (
                    <button key={level} type="button" aria-pressed={pendingLevel === level} className={`${btn(pendingLevel === level ? 'active' : level === FULL ? 'accent' : 'secondary')} ${level === FULL ? 'col-span-2' : ''}`} onClick={() => setPendingLevel(level)} title={hint}>{l}{level >= 32 && !pro ? <span className="font-mono text-[10px] opacity-75">{tr('PRO')}</span> : null}</button>
                  ))}
                </div>
                <div className="grid h-7 grid-cols-[minmax(72px,38%)_1fr_44px] items-center gap-2">
                  <span className="text-sand/55">{tr('Ajuste fino')}</span>
                  <input type="range" min={1} max={128} step={1} value={fine} onChange={(e) => { setFine(Number(e.target.value)); setPendingLevel(Number(e.target.value)) }} className="vl-range" style={{ '--p': `${((fine - 1) / 127) * 100}%` } as unknown as CSSProperties} aria-label={tr('Tiros')} />
                  <span className="text-right font-mono tabular-nums text-sand">{fine}</span>
                </div>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('2 · Aplique nos vidros selecionados')}</p>
                <button type="button" className={`${btn('primary')} w-full`} disabled={pendingLevel === null || !glassSel.size} onClick={applyArmor}>
                  {pendingLevel === null ? tr('Escolha um nível') : !glassSel.size ? tr('Selecione os vidros') : `Aplicar ${levelLabel(pendingLevel)} em ${glassSel.size} vidro(s)`}
                  {pendingLevel !== null && materialFor(pendingLevel) === 123 && !pro ? <span className="font-mono text-[10px] opacity-75">{tr('PRO')}</span> : null}
                </button>
                <div className="flex flex-col gap-0.5 border border-sand/10 p-2 font-mono text-[11px] tabular-nums">
                  <span className="text-sand/55">{tr('Aplicado (vai no export):')}</span>
                  {armor.size ? [...armor].map(([child, level]) => <span key={child} className="text-sand">{glassRows.find((g) => g.child === child)?.bone ?? `filho ${child}`} → {levelLabel(level)}</span>) : <span className="text-sand/35">{tr('nenhuma blindagem')}</span>}
                </div>
                {finiteWithoutCounter.length ? <p className="border-l-2 border-wine bg-wine/[0.18] px-2 py-1.5 text-[11px] text-sand/75">{tr('Sem índice de vidro no jogo para')}{' '}{finiteWithoutCounter.length} {' '}{tr('vidro(s): ficam à prova de bala (123), sem contar tiros.')}</p> : null}
                <p className="text-[11px] leading-snug text-sand/35">{tr('Original = 120, 16 tiros = 122 (vidro forte nativo), Full = 123. Os outros níveis gravam 123 e o pacote leva client/server vellum_armor.lua que conta os tiros por vidro e estilhaça no número escolhido. Atual:')}{' '}{[...new Set(glassRows.flatMap((g) => g.materials))].map((m) => `${m}${MAT_NAME[m] ? ` (${MAT_NAME[m]})` : ''}`).join(', ') || '—'}.</p>
              </div>
            </>
          ) : null}
          {tab === 'export' ? (
            <>
              <div className="flex h-7 shrink-0 items-center border-b border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Build vehicle')}</div>
              <ul className="flex flex-col gap-1 p-3 text-[11px]">
                {([
                  ['Modelo', !!vehicle, vehicle?.yft.name ?? ''],
                  ['Rodas', wheels.length > 0, `${wheels.length} detectada(s)`],
                  ['Vidros', glass.length > 0, `${glass.length} detectado(s)`],
                  ['Armor config', finiteWithoutCounter.length === 0, armor.size ? `${armor.size} vidro(s): ${[...new Set([...armor.values()].map(levelLabel))].join(', ')}` : tr('sem mudança')],
                  [tr('Peças com osso'), noBone === 0, noBone ? `${noBone} malha(s) sem osso` : `${parts.length} malha(s)`],
                  ['Handling', !!vehicleStore.handling(), vehicleStore.handling()?.fromPack ? 'handling.meta do pacote' : 'handling.meta novo (aba Handling)'],
                  ['Materiais/texturas', (vehicle?.view.length ?? 0) > 0, `${vehicle?.view.length ?? 0} textura(s)`],
                  ['Remoções', true, marked.size ? `${marked.size} malha(s)` : 'nenhuma'],
                  ['Collisions YFT', (info?.physics.length ?? 0) > 0, `${info?.physics.length ?? 0} filho(s) de física`],
                ] as Array<[string, boolean, string]>).map(([l, ok, d]) => (
                  <li key={l} className="flex h-6 items-center gap-2"><span className={`font-mono ${ok ? 'text-sand' : 'text-wine-hover'}`}>{ok ? '✓' : '!'}</span><span className="text-sand/75">{l}</span><span className="ml-auto truncate font-mono tabular-nums text-sand/55">{d}</span></li>
                ))}
              </ul>
              {vehicle?.hi ? <p className="mx-3 border-l-2 border-wine bg-wine/[0.18] px-2 py-1.5 text-[11px] text-sand/75">{pro ? `${vehicle.hi.name} recebe as mesmas remoções e vidros (casados por osso, shader e posição).` : `FREE: ${vehicle.hi.name} vai sem edição (a peça removida pode voltar de perto). Editar o _hi.yft é PRO.`}</p> : null}
              <div className="flex flex-col gap-2 p-3"><ShieldToggle /><button type="button" className={`${btn('primary', 'lg')} w-full`} disabled={!vehicle || exporting} onClick={() => void exportVehicle()}>{exporting ? tr('Gravando…') : tr('Exportar pacote FiveM (.zip)')}<CostTag action={vehicle && needsPro(vehicle, vehicleStore.edits()) && (pro || [...armor.values()].some((l) => materialFor(l) === 123)) ? 'vehicle_pro' : 'vehicle'} /></button></div>
            </>
          ) : null}
          </div>
          {vehicle?.metas.length ? (
            <>
              <div className="flex h-7 items-center border-y border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Metas')}</div>
              <ul className="p-3">{vehicle.metas.map((m) => <li key={m.name} className="truncate font-mono text-[11px] text-sand/75" title={m.name}>{m.name}</li>)}</ul>
            </>
          ) : null}
        </aside>
      </div>
    </div>
  )
}
