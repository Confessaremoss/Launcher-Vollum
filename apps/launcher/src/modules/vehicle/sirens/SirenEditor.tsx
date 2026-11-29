// Carros › Sirene / Lightbar (PRO): lê os ossos siren1…siren20 do .yft, configura cor, padrão, BPM,
// alcance e som, mostra o pisca no 3D e exporta o resource FiveM (carcols + carvariations + .yft).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { api, canExport, type VehicleInfo } from '../../../api'
import { btn, segGroup, segItem } from '../../../app/buttons'
import { Icon } from '../../../app/icons'
import { CostTag, TokenCoin } from '../../../app/plan'
import { errorMessage } from '../../../messages'
import { StepHeader } from '../../../ui'
import { loadVehicle, vehicleStore, type LoadStep } from '../store'
import { VehicleViewer } from '../viewer'
import {
  AUDIO, COLORS, COLOR_PAIRS, ID_MAX, ID_MIN, MAX_SIRENS, PATTERNS, applyColorPair, carcolsIds, initialSetup, isLightPart, isOn, mirrorPatch, sirenSlot, validate,
  type Pattern, type Siren, type SirenSetup,
} from './model'
import { buildSirenPack } from './pack'
import { SirenPanel, type PanelLights } from './SirenPanel'

const STEPS: Record<LoadStep, string> = { yft: 'Identificando YFT', ytd: 'Lendo YTD e metas', preview: 'Montando preview 3D' }
const label = 'font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55'
const input = 'h-7 min-w-0 rounded-[2px] border border-sand/20 bg-ink-800 px-2 font-mono text-xs tabular-nums text-sand outline-none focus:border-sand'

function Num({ value, onChange, min, max, step = 0.01, title }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; title: string }) {
  return (
    <input type="number" aria-label={title} title={title} className={`${input} w-full`} value={value} min={min} max={max} step={step}
      onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n))) }} />
  )
}

export function SirenEditor() {
  const vehicle = useSyncExternalStore(vehicleStore.subscribe, vehicleStore.get)
  const host = useRef<HTMLDivElement | null>(null)
  const viewer = useRef<VehicleViewer | null>(null)
  const [info, setInfo] = useState<VehicleInfo | null>(null)
  const [setup, setSetup] = useState<SirenSetup | null>(null)
  const [sel, setSel] = useState(1)
  const [playing, setPlaying] = useState(true)
  const [step, setStep] = useState<LoadStep | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [panel, setPanel] = useState(true)
  /** Estado do giroflex do controlador (quando ligado, comanda o pisca do 3D). */
  const panelLights = useRef<PanelLights>({ active: false, a: false, b: false, strobe: false, takedown: false, advisor: -1 })

  useEffect(() => {
    if (!host.current) return
    const v = new VehicleViewer(host.current)
    viewer.current = v
    return () => v.dispose()
  }, [])

  // Veículo novo (o mesmo aberto no Vehicle Editor): preview, ossos e configuração inicial.
  useEffect(() => {
    const v = viewer.current
    setInfo(null)
    setSetup(null)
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
      try {
        const i = await api.cw.vehicleInfo(vehicle.yft.data)
        if (off) return
        setInfo(i)
        const present = (i.bones ?? []).map((b) => sirenSlot(b.name)).filter((n): n is number => n !== null)
        setSetup(initialSetup(vehicle.name, present))
        setSel(present[0] ?? 1)
      } catch (e) { if (!off) setMsg(errorMessage(e)) }
    })()
    return () => { off = true }
  }, [vehicle])

  const bonePos = useMemo(() => {
    const m = new Map<number, [number, number, number]>()
    for (const b of info?.bones ?? []) { const n = sirenSlot(b.name); if (n !== null && !m.has(n)) m.set(n, b.pos) }
    return m
  }, [info])
  const present = useMemo(() => [...bonePos.keys()].sort((a, b) => a - b), [bonePos])
  const lightParts = useMemo(() => (vehicle?.parts ?? []).filter((p) => isLightPart(p.bone, p.name)), [vehicle])
  const existingIds = useMemo(() => {
    const cc = vehicle?.metas.find((m) => m.name.toLowerCase() === 'carcols.meta')
    return cc ? carcolsIds(new TextDecoder().decode(cc.data)) : []
  }, [vehicle])
  const siren = setup?.sirens.find((s) => s.slot === sel) ?? null
  const checks = setup ? validate(setup, present, existingIds) : []
  const blocked = checks.some((c) => c.blocking && !c.ok)

  // GTA (X dir., Y frente, Z cima) → Y-up do preview.
  const toView = (s: Siren): [number, number, number] => { const p = bonePos.get(s.slot) ?? [0, 0, 0]; return [p[0] + s.dx, p[1] + s.dz, p[2] - s.dy] }
  useEffect(() => {
    const v = viewer.current
    if (!v || !setup) return
    v.setSirens(setup.sirens.filter((s) => s.enabled && bonePos.has(s.slot)).map((s) => ({ slot: s.slot, pos: toView(s), color: s.color, selected: s.slot === sel })))
    const offs = new Map<string, [number, number, number]>()
    for (const s of setup.sirens) if (s.enabled && (s.dx || s.dy || s.dz)) offs.set(`siren${s.slot}`, [s.dx, s.dz, -s.dy])
    v.offsetBones(offs)
  }, [setup, sel, bonePos])

  // Preview do pisca: um passo da sequência por batida (BPM); rotativo pulsa no ritmo do giro.
  useEffect(() => {
    if (!setup) return
    let raf = 0
    const t0 = performance.now()
    const tick = () => {
      const t = (performance.now() - t0) / 1000
      const on = new Map<number, number>()
      const p = panelLights.current
      for (const s of setup.sirens) {
        if (!s.enabled) continue
        // Controlador ligado: o pisca segue o ritmo do tom (grupo A/B), Aux 1 strobe acende tudo.
        if (p.active) { on.set(s.slot, p.strobe || (s.group === 'A' ? p.a : p.b) ? 1 : 0); continue }
        const lit = !playing ? 1 : s.pattern === 'rotativo' ? 0.5 + 0.5 * Math.sin(t * s.rotationSpeed * Math.PI * 2 + (s.group === 'B' ? Math.PI : 0)) : isOn(s, setup.bpm, t) ? 1 : 0
        on.set(s.slot, lit * Math.min(1, (setup.brightness ?? 100) / 100))
      }
      viewer.current?.setSirenStates(on)
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [setup, playing])

  const patch = (p: Partial<SirenSetup>) => setSetup((c) => (c ? { ...c, ...p } : c))
  const patchSiren = (slot: number, p: Partial<Siren>) => setSetup((c) => (c ? { ...c, sirens: c.sirens.map((s) => (s.slot === slot ? { ...s, ...p } : s)) } : c))
  const nextFree = () => present.find((n) => !setup?.sirens.find((s) => s.slot === n)?.enabled)
  const add = () => {
    const n = nextFree()
    if (n === undefined) { setMsg(`Todos os ossos de sirene do .yft já estão em uso (${present.length}). Para mais pontos, o modelo precisa de mais ossos sirenN (Blender/Sollumz ou ZModeler).`); return }
    patchSiren(n, { enabled: true })
    setSel(n)
  }
  const duplicate = () => {
    const n = nextFree()
    if (!siren || n === undefined) { setMsg('Sem osso de sirene livre para duplicar.'); return }
    const { slot: _s, ...rest } = siren
    patchSiren(n, { ...rest, enabled: true, dx: 0, dy: 0, dz: 0, rx: 0, ry: 0, rz: 0 })
    setSel(n)
  }
  /** Copiar para o outro lado: o próximo osso sirenN livre vai para a posição espelhada (esquerda ↔ direita). */
  const mirror = () => {
    const n = nextFree()
    const from = siren ? bonePos.get(siren.slot) : undefined
    const to = n === undefined ? undefined : bonePos.get(n)
    if (!siren || !from) { setMsg('Selecione uma sirene que tenha osso no .yft.'); return }
    if (n === undefined || !to) { setMsg(`Sem osso de sirene livre para o outro lado. O launcher só move ossos sirenN que já existem no .yft (${present.length} neste modelo); não cria osso novo.`); return }
    const p = mirrorPatch(siren, from, to)
    if ([p.dx ?? 0, p.dy ?? 0, p.dz ?? 0].some((v) => Math.abs(v) > 5)) { setMsg(`O osso siren${n} está longe demais da posição espelhada (mais de 5 m). Use outro modelo ou mova pelos campos.`); return }
    patchSiren(n, p)
    setSel(n)
    setMsg(`siren${siren.slot} copiada para o outro lado no osso siren${n}.`)
  }
  const isolateLights = () => {
    const keep = new Set(lightParts.map((p) => p.name))
    if (!keep.size) { setMsg('Nenhuma peça de luz (siren, lightbar, extra_*) detectada pelo nome. Os pontos de sirene continuam visíveis.'); return }
    viewer.current?.setHidden(new Set((vehicle?.parts ?? []).map((p) => p.name).filter((n) => !keep.has(n))))
    viewer.current?.focusMany([...keep])
  }

  const open = async (files: FileList | null) => {
    if (!files?.length) return
    setMsg(null)
    try { await loadVehicle([...files], setStep) } catch (e) { setMsg(errorMessage(e)) } finally { setStep(null) }
  }

  const exportPack = async () => {
    if (!vehicle || !setup || blocked || exporting) return
    if (!(await canExport('siren'))) return
    setExporting(true)
    setMsg(null)
    try {
      const { data, notes } = await buildSirenPack(vehicle, setup)
      const path = await api.saveExport(`${vehicle.name}_sirene.zip`, data, 'siren')
      setMsg(`Pacote FiveM salvo em ${path} · sirenSettings ${setup.id}.${notes.length ? ` ${notes.join(' ')}` : ''}`)
    } catch (e) {
      setMsg(errorMessage(e))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-sand">Sirene / Lightbar</span>
        {vehicle ? <span className="min-w-0 truncate font-mono text-[11px] tabular-nums text-sand/55">{vehicle.yft.name} · {present.length} osso(s) de sirene</span> : null}
        <span className="ml-auto"><TokenCoin /></span>
      </header>
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[clamp(220px,15vw,300px)] shrink-0 flex-col border-r border-sand/10 bg-ink-900 text-xs">
          <StepHeader n={1}>Veículo</StepHeader>
          <div className="flex gap-1 p-2">
            <label className={`${btn('primary')} min-w-0 flex-1 cursor-pointer`}>
              {vehicle ? 'Trocar veículo' : 'Carregar veículo'}
              <input type="file" multiple accept=".yft,.ytd,.meta,.zip" className="hidden" onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
            </label>
            <label className={`${btn()} cursor-pointer`} title="Pasta do resource (stream/, data/...)">
              <Icon name="folder" className="h-3.5 w-3.5" />Pasta
              <input type="file" multiple className="hidden" {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
            </label>
          </div>
          <StepHeader n={2} right={<span className="font-mono text-[10px] tabular-nums text-sand/35">{setup ? setup.sirens.filter((s) => s.enabled).length : 0}/{MAX_SIRENS}</span>}>Pontos de sirene</StepHeader>
          <div className="grid grid-cols-3 gap-1 p-2">
            <button type="button" className={btn()} disabled={!setup} onClick={add} title="Liga o próximo osso sirenN livre do .yft">Adicionar</button>
            <button type="button" className={btn()} disabled={!siren?.enabled} onClick={duplicate} title="Copia a cor e o padrão para o próximo osso livre">Duplicar</button>
            <button type="button" className={btn()} disabled={!siren?.enabled} onClick={() => siren && patchSiren(siren.slot, { enabled: false })}>Remover</button>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto py-1">
            {!setup ? <li className="px-3 py-2 text-sand/35">{vehicle ? 'Lendo os ossos…' : 'Carregue um veículo com ossos siren1…siren20.'}</li> : null}
            {setup?.sirens.map((s) => {
              const has = bonePos.has(s.slot)
              return (
                <li key={s.slot}>
                  <button type="button" onClick={() => setSel(s.slot)}
                    className={`flex h-[30px] w-full items-center gap-2 px-3 text-left ${sel === s.slot ? 'bg-wine/[0.18] text-sand' : has ? 'text-sand/75 hover:bg-white/[0.03]' : 'text-sand/35'}`}>
                    <input type="checkbox" checked={s.enabled} disabled={!has} aria-label={`Ligar siren${s.slot}`} onClick={(e) => e.stopPropagation()} onChange={(e) => patchSiren(s.slot, { enabled: e.target.checked })} />
                    <span className="w-16 font-mono">siren{s.slot}</span>
                    <span className="h-3 w-3 shrink-0 rounded-[2px] border border-sand/20" style={{ background: s.enabled ? s.color : 'transparent' }} />
                    <span className="min-w-0 flex-1 truncate text-[11px] text-sand/55">{has ? (s.enabled ? PATTERNS.find(([p]) => p === s.pattern)?.[1] : 'desligada') : 'sem osso'}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {lightParts.length ? (
            <div className="border-t border-sand/10 p-2">
              <p className={label}>Peças de luz ({lightParts.length})</p>
              <p className="mt-1 max-h-20 overflow-y-auto font-mono text-[11px] text-sand/55">{[...new Set(lightParts.map((p) => p.bone))].join(' · ')}</p>
            </div>
          ) : null}
        </aside>

        <section className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex h-9 shrink-0 items-center gap-1 border-b border-sand/10 px-2">
            <div className={segGroup}>
              <button type="button" className={segItem(playing)} onClick={() => setPlaying(true)}>Piscar</button>
              <button type="button" className={segItem(!playing)} onClick={() => setPlaying(false)}>Parado</button>
            </div>
            <span className="min-w-0 flex-1" />
            <button type="button" className={btn(panel ? 'active' : 'secondary')} onClick={() => setPanel(!panel)} title="Mostra/esconde o controlador de sirene (simulador de som e luzes)">Controlador</button>
            <button type="button" className={btn()} disabled={!vehicle} onClick={isolateLights} title="Mostra só as peças de luz (siren, lightbar, extra_*)">Isolar luzes</button>
            <button type="button" className={btn()} disabled={!vehicle} onClick={() => viewer.current?.setHidden(new Set())}>Mostrar tudo</button>
            <button type="button" className={btn()} disabled={!vehicle} onClick={() => viewer.current?.view('top')}>Topo</button>
            <button type="button" className={btn()} disabled={!vehicle} onClick={() => viewer.current?.view('reset')}>Reset</button>
          </div>
          <div ref={host} className="relative min-h-0 flex-1 bg-[#161616]">
            {!vehicle ? (
              <div className="absolute inset-0 grid place-items-center p-6 text-center text-xs text-sand/55">
                <div className="flex max-w-sm flex-col items-center gap-3">
                  <p className="text-sm text-sand">Abra o .yft da viatura (ou o .zip / pasta do addon)</p>
                  <p>O VELLUM lê os ossos siren1…siren20 do modelo. É neles que o GTA acende as luzes da sirene.</p>
                  <label className={`${btn('primary', 'lg')} cursor-pointer`}>
                    <Icon name="upload" className="h-3.5 w-3.5" />Arquivos ou .zip
                    <input type="file" multiple accept=".yft,.ytd,.meta,.zip" className="hidden" onChange={(e) => { void open(e.target.files); e.target.value = '' }} />
                  </label>
                </div>
              </div>
            ) : null}
            {step ? <span className="absolute right-3 top-3 border border-sand/10 bg-ink-900 px-2 py-1 font-mono text-[11px] text-sand/75">{STEPS[step]}…</span> : null}
          </div>
          {panel ? (
            <SirenPanel
              colorA={setup?.sirens.find((s) => s.enabled && s.group === 'A')?.color ?? '#ff0000'}
              colorB={setup?.sirens.find((s) => s.enabled && s.group === 'B')?.color ?? '#0033ff'}
              onLights={(l) => { panelLights.current = l }}
            />
          ) : null}
        </section>

        <aside className="flex w-[clamp(260px,18vw,340px)] shrink-0 flex-col overflow-y-auto border-l border-sand/10 bg-ink-900 text-xs">
          <StepHeader n={3}>{siren ? `siren${siren.slot}` : 'Sirene'}</StepHeader>
          {siren && setup ? (
            <div className="flex flex-col gap-2 p-3">
              {!bonePos.has(siren.slot) ? <p className="border-l-2 border-wine bg-wine/[0.18] px-2 py-1.5 text-sand/75">Este .yft não tem o osso siren{siren.slot}.</p> : null}
              <p className={label}>Cor</p>
              <div className="flex flex-wrap items-center gap-1">
                {COLORS.map(([c, n]) => (
                  <button key={c} type="button" title={n} aria-label={n} aria-pressed={siren.color === c} onClick={() => patchSiren(siren.slot, { color: c })}
                    className={`h-6 w-6 rounded-[2px] border ${siren.color === c ? 'border-sand' : 'border-sand/20'}`} style={{ background: c }} />
                ))}
                <input type="color" aria-label="Cor personalizada" value={siren.color} onChange={(e) => patchSiren(siren.slot, { color: e.target.value })} className="h-6 w-8 cursor-pointer rounded-[2px] border border-sand/20 bg-transparent" />
              </div>
              <p className={label}>Padrão</p>
              <select className={input} value={siren.pattern} onChange={(e) => patchSiren(siren.slot, { pattern: e.target.value as Pattern })}>
                {PATTERNS.map(([p, n]) => <option key={p} value={p}>{n}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <div><p className={label}>Grupo (sincronia)</p>
                  <div className={`${segGroup} mt-1 w-full`}>
                    {(['A', 'B'] as const).map((g) => <button key={g} type="button" className={`${segItem(siren.group === g)} flex-1`} onClick={() => patchSiren(siren.slot, { group: g })}>{g}</button>)}
                  </div>
                </div>
                <div><p className={label}>Intensidade</p><div className="mt-1"><Num title="Intensidade" value={siren.intensity} min={0.1} max={10} step={0.1} onChange={(v) => patchSiren(siren.slot, { intensity: v })} /></div></div>
              </div>
              {siren.pattern === 'rotativo' ? <div><p className={label}>Velocidade do giro</p><div className="mt-1"><Num title="Velocidade do giro" value={siren.rotationSpeed} min={0.5} max={10} step={0.1} onChange={(v) => patchSiren(siren.slot, { rotationSpeed: v })} /></div></div> : null}
              <div className="grid grid-cols-2 gap-2">
                <div><p className={label}>Halo (corona)</p><div className="mt-1"><Num title="Halo" value={siren.corona} min={0} max={100} step={1} onChange={(v) => patchSiren(siren.slot, { corona: v })} /></div></div>
                <div className="flex flex-col justify-end gap-1">
                  <label className="flex items-center gap-1.5 text-sand/75"><input type="checkbox" checked={siren.spot} onChange={(e) => patchSiren(siren.slot, { spot: e.target.checked })} />Facho (spot)</label>
                  <label className="flex items-center gap-1.5 text-sand/75"><input type="checkbox" checked={siren.castShadows} onChange={(e) => patchSiren(siren.slot, { castShadows: e.target.checked })} />Sombras</label>
                </div>
              </div>
              <p className={label}>Posição (m) · X dir. · Y frente · Z cima</p>
              <div className="grid grid-cols-3 gap-1">
                {(['dx', 'dy', 'dz'] as const).map((k) => <Num key={k} title={k} value={siren[k]} min={-5} max={5} step={0.01} onChange={(v) => patchSiren(siren.slot, { [k]: v } as Partial<Siren>)} />)}
              </div>
              <p className={label}>Rotação (°)</p>
              <div className="grid grid-cols-3 gap-1">
                {(['rx', 'ry', 'rz'] as const).map((k) => <Num key={k} title={k} value={siren[k]} min={-180} max={180} step={1} onChange={(v) => patchSiren(siren.slot, { [k]: v } as Partial<Siren>)} />)}
              </div>
              <button type="button" className={`${btn()} w-full`} disabled={!siren.enabled || !bonePos.has(siren.slot)} onClick={mirror} title="Liga o próximo osso sirenN livre na posição espelhada (esquerda ↔ direita), com a mesma cor e padrão">Copiar para o outro lado</button>
              <p className="text-[11px] leading-snug text-sand/35">Mover ou girar grava o osso no .yft (e no _hi.yft). Sem mudança, o .yft vai igual ao original.</p>
            </div>
          ) : <p className="p-3 text-sand/35">Selecione uma sirene.</p>}

          <StepHeader n={4}>Configuração (carcols.meta)</StepHeader>
          {setup ? (
            <div className="flex flex-col gap-2 p-3">
              <div className="grid grid-cols-2 gap-2">
                <div><p className={label}>ID sirenSettings</p><div className="mt-1"><Num title={`ID (${ID_MIN}–${ID_MAX})`} value={setup.id} min={ID_MIN} max={ID_MAX} step={1} onChange={(v) => patch({ id: Math.round(v) })} /></div></div>
                <div><p className={label}>BPM</p><div className="mt-1"><Num title="BPM (60–1500): velocidade do pisca, uma só para o carro inteiro" value={setup.bpm} min={60} max={1500} step={10} onChange={(v) => patch({ bpm: Math.round(v) })} /></div></div>
              </div>
              <div><p className={label}>Brilho de todas as luzes (%)</p><div className="mt-1"><Num title="Brilho (10–200%): multiplica a intensidade de cada sirene" value={setup.brightness ?? 100} min={10} max={200} step={5} onChange={(v) => patch({ brightness: Math.round(v) })} /></div></div>
              <div><p className={label}>Cores (grupo A / grupo B)</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {COLOR_PAIRS.map(([a, b, n]) => (
                    <button key={n} type="button" title={`${n}: aplica nas sirenes ligadas (A = 1ª cor, B = 2ª)`} aria-label={n} onClick={() => setSetup((c) => (c ? applyColorPair(c, a, b) : c))}
                      className="h-6 w-6 rounded-[2px] border border-sand/20 hover:border-sand/[0.38]" style={{ background: `linear-gradient(90deg, ${a} 50%, ${b} 50%)` }} />
                  ))}
                </div>
              </div>
              <div><p className={label}>Nome</p><input className={`${input} mt-1 w-full`} value={setup.name} maxLength={48} onChange={(e) => patch({ name: e.target.value.replace(/[^A-Za-z0-9_]/g, '') })} /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><p className={label}>Alcance (m)</p><div className="mt-1"><Num title="Alcance" value={setup.range} min={5} max={200} step={1} onChange={(v) => patch({ range: v })} /></div></div>
                <div><p className={label}>Cone externo (°)</p><div className="mt-1"><Num title="Cone" value={setup.outerCone} min={10} max={180} step={1} onChange={(v) => patch({ outerCone: v })} /></div></div>
              </div>
              <div><p className={label}>Som da sirene (vehicles.meta)</p>
                <select className={`${input} mt-1 w-full`} value={setup.audio} onChange={(e) => patch({ audio: e.target.value })}>
                  {AUDIO.map(([a, n]) => <option key={a || 'keep'} value={a}>{n}</option>)}
                </select>
              </div>
            </div>
          ) : null}

          <StepHeader n={5}>Validar e exportar</StepHeader>
          <div className="flex flex-col gap-1 p-3">
            {checks.map((c) => (
              <div key={c.label} className="flex items-start gap-2">
                <span className={`mt-0.5 h-2 w-2 shrink-0 rounded-[2px] ${c.ok ? 'bg-sand/55' : c.blocking ? 'bg-wine' : 'border border-wine'}`} />
                <span className="min-w-0 flex-1"><span className="text-sand/75">{c.label}</span> <span className="text-sand/35">· {c.detail}</span></span>
              </div>
            ))}
            <button type="button" className={`${btn('primary', 'lg')} mt-2 w-full`} disabled={!vehicle || !setup || blocked || exporting} onClick={() => void exportPack()}>
              {exporting ? 'Gravando…' : blocked ? 'Corrija os itens em vermelho' : 'Exportar resource FiveM (.zip)'}<CostTag action="siren" />
            </button>
          </div>
        </aside>
      </div>
    </div>
  )
}
