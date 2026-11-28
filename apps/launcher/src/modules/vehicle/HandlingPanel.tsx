// Aba Handling do Vehicle Editor: lê o handling.meta do pacote (ou um modelo válido), edita os
// campos principais com slider + número, presets, cópia do XML e pacote FiveM.
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { btn } from '../../app/buttons'
import { Handling, PRESETS, SECTIONS, handlingNameOf, kmh, mph, template, type Field } from './handling'
import type { Vehicle } from './store'

export type HandlingState = { xml: string; original: string; name: string; fromPack: boolean }

/** handling.meta do pacote ou modelo novo com o handlingName real do carro. */
export function initialHandling(v: Vehicle): HandlingState {
  const meta = v.metas.find((m) => m.name.toLowerCase() === 'handling.meta')
  const vehicles = v.metas.find((m) => m.name.toLowerCase() === 'vehicles.meta')
  const name = handlingNameOf(vehicles ? new TextDecoder().decode(vehicles.data) : null, v.name)
  const xml = meta ? new TextDecoder().decode(meta.data) : template(name)
  return { xml, original: xml, name, fromPack: !!meta }
}

function Row({ f, value, onChange }: { f: Field; value: number; onChange: (v: number) => void }) {
  const pct = Math.min(100, Math.max(0, ((value - f.min) / (f.max - f.min)) * 100))
  return (
    <label className="grid h-7 grid-cols-[minmax(72px,38%)_1fr_64px] items-center gap-2" title={f.key}>
      <span className="truncate text-xs text-sand/55">{f.label}</span>
      <input type="range" min={f.min} max={f.max} step={f.step} value={value} onChange={(e) => onChange(Number(e.target.value))}
        className="vl-range" style={{ '--p': `${pct}%` } as unknown as CSSProperties} />
      <input type="number" value={f.int ? Math.round(value) : Number(value.toFixed(3))} step={f.step} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(n) }}
        className="h-6 w-full rounded-[2px] border border-sand/20 bg-ink-800 px-1 text-right font-mono text-[11px] tabular-nums text-sand outline-none focus:border-sand" />
    </label>
  )
}

export function HandlingPanel({ state, onChange, onRaise, onCom, onCopy, onPack }: {
  state: HandlingState
  onChange: (xml: string) => void
  onRaise: (m: number) => void
  onCom: (v: [number, number, number] | null) => void
  onCopy: (itemXml: string) => void
  onPack: () => void
}) {
  const h = useMemo(() => { try { return new Handling(state.xml, state.name) } catch { return null } }, [state.xml, state.name])
  const [open, setOpen] = useState<Record<string, boolean>>({ 'Motor & velocidade': true })
  const [showCom, setShowCom] = useState(false)
  useEffect(() => { if (h) onRaise(h.get('fSuspensionRaise') ?? 0) }, [h]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onCom(h && showCom ? h.vec('vecCentreOfMassOffset') : null) }, [h, showCom]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!h) return <p className="p-3 text-xs text-sand">O handling.meta deste pacote não é um XML válido.</p>

  const edit = (fn: (x: Handling) => void) => { fn(h); onChange(h.xml()) }
  const applyPreset = (i: number) => {
    if (i < 0) { onChange(state.original); return }
    const base = new Handling(state.original, state.name)
    const p = PRESETS[i]!
    for (const [k, v] of Object.entries(p.set ?? {})) base.set(k, v)
    for (const [k, m] of Object.entries(p.mult ?? {})) { const v = base.get(k); if (v !== null) base.set(k, v * m, k.startsWith('n')) }
    onChange(base.xml())
  }
  const flat = h.get('fInitialDriveMaxFlatVel') ?? 0
  const com = h.vec('vecCentreOfMassOffset')

  return (
    <div className="flex flex-col text-xs">
      <div className="flex flex-col gap-1 border-b border-sand/10 p-3">
        <p className="flex justify-between"><span className="text-sand/55">handlingName</span><span className="font-mono text-sand">{h.name}</span></p>
        <p className="text-[11px] text-sand/35">{state.fromPack ? 'Lido do handling.meta do pacote.' : 'O pacote não trouxe handling.meta: modelo novo com o handlingName do carro.'}</p>
      </div>
      <div className="grid grid-cols-3 gap-1 border-b border-sand/10 p-3">
        <button type="button" className={btn()} onClick={() => applyPreset(-1)}>Original</button>
        {PRESETS.map((p, i) => <button key={p.name} type="button" className={btn()} onClick={() => applyPreset(i)}>{p.name}</button>)}
      </div>
      {SECTIONS.map((s) => (
        <div key={s.title} className="border-b border-sand/10">
          <button type="button" onClick={() => setOpen((o) => ({ ...o, [s.title]: !o[s.title] }))} aria-expanded={!!open[s.title]}
            className="flex h-7 w-full items-center justify-between px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55 hover:text-sand">
            {s.title}<span aria-hidden="true">{open[s.title] ? '−' : '+'}</span>
          </button>
          {open[s.title] ? (
            <div className="flex flex-col gap-0.5 px-3 pb-3">
              {s.fields.map((f) => <Row key={f.key} f={f} value={h.get(f.key) ?? f.min} onChange={(v) => edit((x) => x.set(f.key, v, f.int))} />)}
              {s.title === 'Motor & velocidade' ? (
                <p className="mt-1 flex justify-end gap-3 font-mono text-[11px] tabular-nums text-sand"><span>≈ {Math.round(kmh(flat))} km/h</span><span className="text-sand/55">{Math.round(mph(flat))} mph</span></p>
              ) : null}
              {s.title === 'Suspensão & centro de gravidade' ? (
                <div className="mt-1 flex flex-col gap-1">
                  <p className="text-sand/55">vecCentreOfMassOffset</p>
                  <div className="grid grid-cols-3 gap-1">
                    {(['X', 'Y', 'Z'] as const).map((axis, i) => (
                      <label key={axis} className="flex h-6 items-center gap-1 rounded-[2px] border border-sand/20 bg-ink-800 px-1">
                        <span className="font-mono text-[10px] text-sand/55">{axis}</span>
                        <input type="number" step={0.01} value={Number(com[i]!.toFixed(3))} onChange={(e) => { const n = Number(e.target.value); if (!Number.isFinite(n)) return; const v: [number, number, number] = [...com]; v[i] = n; edit((x) => x.setVec('vecCentreOfMassOffset', v)) }}
                          className="min-w-0 flex-1 bg-transparent text-right font-mono text-[11px] tabular-nums text-sand outline-none" />
                      </label>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-sand/75"><input type="checkbox" checked={showCom} onChange={(e) => setShowCom(e.target.checked)} className="accent-wine" />Marcador no carro 3D</label>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ))}
      <div className="flex flex-col gap-1 p-3">
        <button type="button" className={btn()} onClick={() => onCopy(h.itemXml())}>Copiar XML (handling.meta)</button>
        <button type="button" className={`${btn('primary')} w-full`} onClick={onPack}>Exportar pacote FiveM (.zip)</button>
      </div>
    </div>
  )
}
