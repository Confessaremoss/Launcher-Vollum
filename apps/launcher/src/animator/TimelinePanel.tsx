// Timeline do Gun Animator: régua de quadros, Play/Pause/Loop, FPS e chaves de
// posição/rotação/escala por peça ou anexo. Editar um valor grava a chave no quadro atual.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Stage } from './engine'
import type { Project, Vec3 } from './types'
import { REST, advance, newKey, newTimeline, removeKey, sampleTrack, setKey, type Ease, type Pose, type Timeline, type Track } from './timeline'
import { tr } from '../i18n'

type Target = { id: string; label: string }

export function TimelinePanel({ project, update, stage, parts, selected, selectedAttach, active, onNeedPart }: {
  project: Project
  update: (fn: (p: Project) => Project) => void
  stage: Stage | null
  /** Malhas do modelo aberto. */
  parts: string[]
  /** Malha selecionada no viewport. */
  selected: string | null
  /** Anexo selecionado no Outliner (o gizmo grava a chave nele). */
  selectedAttach: string | null
  active: boolean
  /** Uma peça precisa estar em "Peças animadas" para ter pivô. */
  onNeedPart: (mesh: string) => void
}) {
  const tl: Timeline = project.timeline ?? newTimeline()
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [target, setTarget] = useState<string>('')
  const frameRef = useRef(0)
  const ruler = useRef<HTMLDivElement>(null)

  const targets: Target[] = [
    ...parts.map((m) => ({ id: `part:${m}`, label: m })),
    ...(project.attachments ?? []).map((a) => ({ id: `attach:${a.id}`, label: `anexo · ${a.name}` })),
    ...project.effects.filter((e) => e.kind === 'pictures' && e.model).map((e) => ({ id: `effect:${e.id}`, label: `efeito 3D · ${e.name}` })),
  ]
  useEffect(() => {
    if (selected) setTarget(`part:${selected}`)
  }, [selected])
  useEffect(() => {
    if (selectedAttach) setTarget(`attach:${selectedAttach}`)
  }, [selectedAttach])
  const current = target || targets[0]?.id || ''
  const track = tl.tracks.find((t) => t.target === current)
  const keyed = tl.tracks.some((t) => t.keys.length > 0)

  // Mostra a pose do quadro no viewport (ou desliga quando não há chaves).
  useEffect(() => {
    stage?.setTimelineFrame(keyed ? frame : null)
  }, [stage, frame, keyed])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const step = (now: number) => {
      const r = advance(frameRef.current, (now - last) / 1000, tl)
      last = now
      frameRef.current = r.frame
      setFrame(r.frame)
      if (r.ended) setPlaying(false)
      else raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [playing, tl.fps, tl.frames, tl.loop])

  const go = (f: number) => {
    const next = Math.max(0, Math.min(tl.frames, Math.round(f)))
    frameRef.current = next
    setFrame(next)
  }

  const setTl = (fn: (t: Timeline) => Timeline) => update((p) => ({ ...p, timeline: fn(p.timeline ?? newTimeline()) }))
  const setTrackKeys = (id: string, fn: (keys: Track['keys']) => Track['keys']) =>
    setTl((t) => {
      const existing = t.tracks.find((x) => x.target === id)
      const tracks = existing
        ? t.tracks.map((x) => (x.target === id ? { ...x, keys: fn(x.keys) } : x))
        : [...t.tracks, { target: id, keys: fn([]) }]
      return { ...t, tracks: tracks.filter((x) => x.keys.length > 0) }
    })

  const at = Math.round(frame)
  // Soltar o gizmo grava a chave do anexo no quadro atual.
  useEffect(() => {
    if (!stage) return
    stage.onAttachmentPose = (id, pose) => {
      setPlaying(false)
      setTrackKeys(`attach:${id}`, (keys) => {
        const ease = keys.find((k) => k.frame === Math.round(frameRef.current))?.ease ?? 'ease'
        return setKey(keys, { ...newKey(Math.round(frameRef.current), pose), ease })
      })
    }
    return () => { stage.onAttachmentPose = () => {} }
  })
  const pose: Pose = (track && sampleTrack(track.keys, frame)) || REST
  const keyHere = track?.keys.find((k) => k.frame === at)

  const ensurePart = () => {
    if (current.startsWith('part:')) {
      const mesh = current.slice(5)
      if (!project.parts.some((p) => p.mesh === mesh)) onNeedPart(mesh)
    }
  }
  const writeKey = (next: Pose, ease: Ease = keyHere?.ease ?? 'ease') => {
    if (!current) return
    ensurePart()
    setPlaying(false)
    setTrackKeys(current, (keys) => setKey(keys, { ...newKey(at, next), ease }))
  }
  const field = (k: keyof Pose, i: 0 | 1 | 2, v: number) => {
    const vec: Vec3 = [...pose[k]]
    vec[i] = v
    writeKey({ ...pose, [k]: vec })
  }

  // Atalhos (só com a aba ativa e fora de campos de texto): Espaço play, I chave, setas quadro.
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target
      if (el instanceof HTMLElement && (el.isContentEditable || el.matches('input,textarea,select'))) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'Space') { e.preventDefault(); setPlaying((p) => !p) }
      else if (e.key.toLowerCase() === 'i') { e.preventDefault(); writeKey(pose) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(frameRef.current - 1) }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(frameRef.current + 1) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const scrub = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = ruler.current?.getBoundingClientRect()
    if (!r) return
    setPlaying(false)
    go(((e.clientX - r.left) / r.width) * tl.frames)
  }
  const pct = (f: number) => `${(Math.min(f, tl.frames) / Math.max(1, tl.frames)) * 100}%`
  const ticks = Array.from({ length: Math.floor(tl.frames / 10) + 1 }, (_, i) => i * 10)

  return (
    <section aria-label={tr('Timeline')} className="flex h-44 shrink-0 flex-col border-t border-sand/10 bg-ink-900 text-xs text-sand/75">
      <div className="flex h-8 shrink-0 items-center gap-2 overflow-x-auto whitespace-nowrap border-b border-sand/10 px-2 [scrollbar-width:none]">
        <button type="button" onClick={() => go(0)} title={tr('Início')} className="h-6 border border-sand/10 px-2 hover:border-sand/[0.38]">|◂</button>
        <button type="button" onClick={() => setPlaying((p) => !p)} aria-pressed={playing} title={tr('Play/Pause (Espaço)')} className={`h-6 w-16 border px-2 ${playing ? 'border-wine bg-wine text-sand' : 'border-sand/10 hover:border-sand/[0.38]'}`}>
          {playing ? tr('Pausar') : tr('Play')}
        </button>
        <label className="flex items-center gap-1"><input type="checkbox" checked={tl.loop} onChange={(e) => setTl((t) => ({ ...t, loop: e.target.checked }))} className="size-3 accent-sand" />{tr('Loop')}</label>
        <span className="mx-1 h-4 w-px bg-sand/15" />
        <label className="flex items-center gap-1">{tr('FPS')}<input type="number" min={1} max={120} value={tl.fps} onChange={(e) => setTl((t) => ({ ...t, fps: Math.max(1, Math.min(120, Number(e.target.value) || 30)) }))} className="h-6 w-12 vl-cut-sm border border-sand/20 bg-ink-800 px-1 font-mono text-sand" />
        </label>
        <label className="flex items-center gap-1">{tr('Quadros')}<input type="number" min={1} max={3600} value={tl.frames} onChange={(e) => setTl((t) => ({ ...t, frames: Math.max(1, Math.min(3600, Number(e.target.value) || 90)) }))} className="h-6 w-14 vl-cut-sm border border-sand/20 bg-ink-800 px-1 font-mono text-sand" />
        </label>
        <span className="font-mono text-sand">{String(at).padStart(4, '0')}</span>
        <span className="font-mono text-sand/35">{(frame / tl.fps).toFixed(2)}s</span>
        <span className="ml-auto flex items-center gap-1.5">
          <select value={current} onChange={(e) => setTarget(e.target.value)} aria-label={tr('Objeto da trilha')} className="h-6 max-w-48 vl-cut-sm border border-sand/20 bg-ink-800 px-1 font-mono text-[11px] text-sand">
            {targets.length === 0 ? <option value="">{tr('abra uma arma')}</option> : null}
            {targets.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <button type="button" disabled={!current} onClick={() => writeKey(pose)} title={tr('Inserir chave (I)')} className="h-6 border border-sand/10 px-2 hover:border-sand/[0.38] disabled:opacity-30">{tr('+ Chave')}{' '}<kbd className="font-mono text-sand/35">I</kbd></button>
          <button type="button" disabled={!keyHere} onClick={() => setTrackKeys(current, (k) => removeKey(k, at))} className="h-6 border border-sand/10 px-2 hover:border-sand/[0.38] disabled:opacity-30">{tr('Apagar')}</button>
          <button type="button" disabled={!keyHere} onClick={() => writeKey(pose, keyHere?.ease === 'ease' ? 'linear' : 'ease')} title={tr('Como chega na próxima chave')} className="h-6 w-28 border border-sand/10 px-2 hover:border-sand/[0.38] disabled:opacity-30">
            {keyHere?.ease === 'linear' ? tr('Linear') : tr('Ease-in-out')}
          </button>
        </span>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="flex w-[clamp(16rem,28vw,22rem)] shrink-0 flex-col gap-1 border-r border-sand/10 p-2">
          {(['pos', 'rot', 'scale'] as const).map((k) => (
            <div key={k} className="flex items-center gap-1">
              <span className="w-16 text-[11px] text-sand/55">{k === 'pos' ? tr('Posição') : k === 'rot' ? 'Rotação °' : 'Escala'}</span>
              {([0, 1, 2] as const).map((i) => (
                <input
                  key={i}
                  type="number"
                  step={k === 'rot' ? 5 : k === 'scale' ? 0.05 : 0.005}
                  aria-label={`${k} ${'XYZ'[i]}`}
                  disabled={!current}
                  value={Number(pose[k][i].toFixed(4))}
                  onChange={(e) => field(k, i, Number(e.target.value) || 0)}
                  className={`h-6 w-0 flex-1 border bg-black px-1 font-mono text-[11px] text-sand disabled:opacity-30 ${keyHere ? 'border-wine/70' : 'border-sand/10'}`}
                />
              ))}
            </div>
          ))}
          <p className="mt-auto text-[10px] text-sand/35">{tr('Editar um valor grava a chave no quadro')}{' '}{at}. Espaço toca, setas mudam o quadro.</p>
        </div>

        <div className="relative min-w-0 flex-1 overflow-y-auto">
          <div ref={ruler} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e) }} onPointerMove={(e) => { if (e.buttons & 1) scrub(e) }}
            className="relative h-5 cursor-ew-resize border-b border-sand/10 font-mono text-[10px] text-sand/35">
            {ticks.map((t) => (
              <span key={t} className="absolute top-0 h-full border-l border-sand/10 pl-0.5" style={{ left: pct(t) }}>{t}</span>
            ))}
          </div>
          {tl.tracks.length === 0 ? <p className="px-3 py-3 text-[11px] text-sand/35">{tr('Sem chaves. Escolha uma peça ou anexo, vá a um quadro e aperte I.')}</p> : null}
          {tl.tracks.map((t) => (
            <div key={t.target} onClick={() => setTarget(t.target)} className={`relative flex h-6 cursor-pointer items-center border-b border-sand/5 ${t.target === current ? 'bg-wine/10' : 'hover:bg-sand/[0.03]'}`}>
              <span className="pointer-events-none absolute left-1 truncate font-mono text-[10px] text-sand/35">{targets.find((x) => x.id === t.target)?.label ?? t.target}</span>
              {t.keys.map((k) => (
                <button
                  key={k.frame}
                  type="button"
                  title={`Quadro ${k.frame}`}
                  onClick={(e) => { e.stopPropagation(); setTarget(t.target); setPlaying(false); go(k.frame) }}
                  className={`absolute size-2.5 -translate-x-1/2 rotate-45 border ${k.frame === at && t.target === current ? 'border-sand bg-sand' : 'border-sand/70 bg-wine'}`}
                  style={{ left: pct(k.frame) }}
                />
              ))}
            </div>
          ))}
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-sand" style={{ left: pct(frame) }} />
        </div>
      </div>
    </section>
  )
}
