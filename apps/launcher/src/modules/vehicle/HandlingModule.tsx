// Carros › Handling: editor do handling.meta + pista de testes com o próprio carro (.yft).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { zip } from '../../animator/export/zip'
import { api } from '../../api'
import { btn, segGroup, segItem } from '../../app/buttons'
import { Icon } from '../../app/icons'
import { CostTag } from '../../app/plan'
import type { AppRoute } from '../../app/moduleRegistry'
import { errorMessage } from '../../messages'
import { StepHeader } from '../../ui'
import { HandlingPanel } from './HandlingPanel'
import { Handling, SECTIONS } from './handling'
import { TestDrive, type AutoTest, type Telemetry } from './sim'
import { vehicleStore } from './store'

const fmt = (n: number | null, d = 2) => (n === null ? '—' : n.toFixed(d))

export function HandlingModule({ onOpen }: { onOpen: (r: AppRoute) => void }) {
  const vehicle = useSyncExternalStore(vehicleStore.subscribe, vehicleStore.get)
  const handling = useSyncExternalStore(vehicleStore.subscribe, vehicleStore.handling)
  const host = useRef<HTMLDivElement>(null)
  const sim = useRef<TestDrive | null>(null)
  const [tele, setTele] = useState<Telemetry | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!host.current) return
    const s = new TestDrive(host.current)
    s.onTelemetry = setTele
    sim.current = s
    return () => s.dispose()
  }, [])

  // Carro na pista com as texturas do .ytd (e as trocadas).
  useEffect(() => {
    const s = sim.current
    if (!s || !vehicle) return
    let off = false
    void (async () => {
      const maps = new Map<string, Uint8Array>()
      for (const t of vehicle.textures) {
        const png = vehicleStore.replaced().get(t.name.toLowerCase()) ?? (t.png ? await api.explorer.readFile(t.png).catch(() => null) : null)
        if (png) maps.set(t.name.toLowerCase(), png)
      }
      if (!off) await s.load(vehicle.glb, maps)
    })()
    return () => { off = true }
  }, [vehicle])

  // Cada ajuste do handling vai na hora para a física.
  const params = useMemo(() => {
    if (!handling) return {}
    try {
      const h = new Handling(handling.xml, handling.name)
      const out: Record<string, number> = {}
      for (const s of SECTIONS) for (const f of s.fields) { const v = h.get(f.key); if (v !== null) out[f.key] = v }
      out.comY = h.vec('vecCentreOfMassOffset')[1]
      return out
    } catch { return {} }
  }, [handling])
  useEffect(() => { sim.current?.setParams(params) }, [params])

  const auto = (k: AutoTest) => sim.current?.startAuto(k)
  const exportPack = async () => {
    if (!vehicle) return
    setBusy(true)
    setMsg(null)
    try {
      // Só o handling.meta (o carro completo, com .yft editado, sai pelo Vehicle Editor).
      const h = vehicleStore.handling()
      if (!h) return
      const root = `${vehicle.name}_handling`
      const pack = zip([
        { path: `${root}/data/handling.meta`, data: h.xml },
        { path: `${root}/fxmanifest.lua`, data: `-- Gerado pelo VELLUM (handling)\nfx_version 'cerulean'\ngame 'gta5'\n\nfiles {\n  'data/handling.meta',\n}\n\ndata_file 'HANDLING_FILE' 'data/handling.meta'\n` },
      ])
      setMsg(`handling.meta salvo em ${await api.saveExport(`${root}.zip`, pack, 'handling')}`)
    } catch (e) { setMsg(errorMessage(e)) } finally { setBusy(false) }
  }

  if (!vehicle || !handling) {
    return (
      <div className="grid h-full place-items-center bg-ink">
        <div className="flex w-[min(420px,90%)] flex-col items-center gap-3 border border-dashed border-sand/20 bg-ink-900 p-6 text-center text-xs text-sand/55">
          <p className="text-sm font-semibold text-sand">Nenhum veículo aberto</p>
          <p>Carregue o carro no Vehicle Editor (.yft, pasta ou .zip). O Handling usa o mesmo veículo e o handling.meta dele.</p>
          <button type="button" className={btn('primary', 'lg')} onClick={() => onOpen('vehicle')}>Abrir Vehicle Editor</button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-sand">Handling</span>
        <span className="min-w-0 truncate font-mono text-[11px] tabular-nums text-sand/55">{vehicle.yft.name} · {handling.name}</span>
        <span className="ml-auto flex shrink-0 gap-2">
          <button type="button" className={btn()} onClick={() => void navigator.clipboard.writeText(new Handling(handling.xml, handling.name).itemXml()).then(() => setMsg('Bloco CHandlingData copiado.')).catch(() => setMsg('Não foi possível copiar.'))}>Copiar XML (handling.meta)</button>
          <button type="button" className={btn('primary')} disabled={busy} onClick={() => void exportPack()}><Icon name="download" className="h-3.5 w-3.5" />{busy ? 'Gerando…' : 'Exportar handling.meta (.zip)'}<CostTag action="handling" /></button>
        </span>
      </header>
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[clamp(300px,24vw,380px)] shrink-0 flex-col border-r border-sand/10 bg-ink-900">
          <StepHeader n={1}>handling.meta</StepHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <HandlingPanel state={handling}
              onChange={(xml) => vehicleStore.setHandling({ ...handling, xml })}
              onRaise={() => {}}
              onCom={() => {}}
              onCopy={(xml) => void navigator.clipboard.writeText(xml).then(() => setMsg('Bloco CHandlingData copiado.'))}
              onPack={() => void exportPack()} />
          </div>
        </aside>
        <section className="flex min-w-[360px] flex-1 flex-col" aria-label="Pista de testes">
          <div className="flex h-9 shrink-0 items-center gap-2 overflow-hidden border-b border-sand/10 bg-ink-800 px-2 text-xs">
            <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Teste automático</span>
            <div className={segGroup} role="group" aria-label="Teste automático">
              {([['drag', 'Arrancada 0–top'], ['brake', 'Frenagem 100–0'], ['curve', 'Curva']] as Array<[AutoTest, string]>).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={tele?.auto === k} onClick={() => auto(k)} className={segItem(tele?.auto === k)}>{l}</button>
              ))}
            </div>
            <span className="min-w-0 flex-1" />
            <button type="button" className={btn('accent')} onClick={() => sim.current?.focus()}>Dirigir (W A S D)</button>
          </div>
          <div className="relative min-h-0 flex-1">
            <div ref={host} className="absolute inset-0 bg-vp" onClick={() => sim.current?.focus()} />
            <div className="pointer-events-none absolute bottom-3 left-3 flex flex-col gap-1 border border-sand/10 bg-ink-900 p-3">
              <p className="font-mono text-4xl font-semibold leading-none tabular-nums text-sand">{Math.round(tele?.kmh ?? 0)}<span className="ml-1 text-xs text-sand/55">km/h</span></p>
              <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-sand/75">
                <span>Marcha <span className="text-sand">{tele?.gear === -1 ? 'R' : tele?.gear ?? 1}</span></span>
                <span className="relative h-1.5 w-28 bg-sand/15"><span className={`absolute inset-y-0 left-0 ${(tele?.rpm ?? 0) > 0.92 ? 'bg-wine-hover' : 'bg-wine'}`} style={{ width: `${Math.round((tele?.rpm ?? 0) * 100)}%` }} /></span>
                <span>RPM</span>
              </div>
            </div>
            <div className="pointer-events-none absolute right-3 top-3 grid grid-cols-[auto_auto] gap-x-4 gap-y-1 border border-sand/10 bg-ink-900 p-3 font-mono text-[11px] tabular-nums">
              <span className="text-sand/55">0–100 km/h</span><span className="text-right text-sand">{fmt(tele?.t100 ?? null)} s</span>
              <span className="text-sand/55">0–200 km/h</span><span className="text-right text-sand">{fmt(tele?.t200 ?? null)} s</span>
              <span className="text-sand/55">Frenagem 100–0</span><span className="text-right text-sand">{fmt(tele?.brake100 ?? null, 1)} m</span>
              <span className="text-sand/55">Ângulo de drift</span><span className="text-right text-sand">{(tele?.drift ?? 0).toFixed(1)}°</span>
              <span className="text-sand/55">Lateral</span><span className="text-right text-sand">{(tele?.lateralG ?? 0).toFixed(2)} g</span>
            </div>
            <p className="pointer-events-none absolute bottom-3 right-3 font-mono text-[10px] text-sand/35">W A S D · Espaço freio de mão · C câmera ({tele?.cam === 'hood' ? 'capô' : tele?.cam === 'side' ? 'lateral' : tele?.cam === 'orbit' ? 'livre' : 'perseguição'}) · Shift livre · R reinicia · clique para dirigir</p>
          </div>
          <p className="shrink-0 border-t border-sand/10 px-3 py-1 text-[10px] text-sand/35">Física simplificada que usa os valores do handling.meta para comparar ajustes. Os números são referência; o resultado final é o do GTA V.</p>
        </section>
      </div>
    </div>
  )
}
