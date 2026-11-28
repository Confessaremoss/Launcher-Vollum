// Viewport do personagem: corpo base do GTA (ou manequim) + peças vestidas (Ctrl+clique combina).
// Barra de estúdio: modo, giro, luz, câmeras, cores, respiração e print PNG sem fundo.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type * as THREE from 'three'
import { api } from '../../api'
import { errorMessage } from '../../messages'
import { zip } from '../../animator/export/zip'
import { MiniViewer } from '../../core/viewport/MiniViewer'
import type { Gender, Slot } from '../clothing/names'
import { ARMS_LABEL, SLOT_ANCHOR, autoArms, coveredBody, fullArmsGlb, loadBody, type Arms } from '../clothing/body'
import { diffuse, modelGlb } from '../clothing/texture'

export type Worn = { id: string; slot: Slot; ydd: Uint8Array; ytd?: Uint8Array; png?: Uint8Array }

const btn = 'h-7 shrink-0 whitespace-nowrap border border-sand/20 px-2.5 text-xs text-sand hover:border-wine disabled:opacity-30'

export function CharacterPreview({ gender, worn, setMsg, onPieceRoot, onFace, toolbarExtra, overlay }: {
  gender: Gender
  worn: Worn[]
  setMsg: (s: string | null) => void
  /** Raiz 3D da última peça vestida (para UV, OBJ, edição). */
  onPieceRoot?: (root: THREE.Object3D | null) => void
  onFace?: (tri: number | null) => void
  toolbarExtra?: ReactNode
  overlay?: ReactNode
}) {
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<MiniViewer | null>(null)
  const [onBody, setOnBody] = useState(true)
  const [spin, setSpin] = useState(false)
  const [light, setLight] = useState(1)
  const [mannequin, setMannequin] = useState('#d6c7b2')
  const [arms, setArms] = useState<Arms>('auto')
  const [armsUsed, setArmsUsed] = useState<Exclude<Arms, 'auto'> | null>(null)
  const [texError, setTexError] = useState<string | null>(null)
  const [bg, setBg] = useState('#0b0b0b')
  const [noBody, setNoBody] = useState(false)
  const [loading, setLoading] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!host.current) return
    const v = new MiniViewer(host.current)
    viewer.current = v
    return () => v.dispose()
  }, [])
  useEffect(() => { if (viewer.current) viewer.current.onFace = onFace ?? (() => {}) }, [onFace])
  useEffect(() => { if (viewer.current) viewer.current.autoRotate = spin }, [spin])
  useEffect(() => { viewer.current?.setBrightness(light) }, [light])
  useEffect(() => { viewer.current?.setColors(parseInt(mannequin.slice(1), 16), parseInt(bg.slice(1), 16)) }, [mannequin, bg, ready])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target
      if (el instanceof HTMLElement && el.matches('input,textarea,select')) return
      if (e.code === 'Space') { e.preventDefault(); setSpin((s) => !s) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const wornKey = worn.map((w) => `${w.id}:${w.ydd.byteLength}:${w.ytd?.byteLength ?? 0}:${w.png?.byteLength ?? 0}`).join('|')
  useEffect(() => {
    let cancelled = false
    const v = viewer.current
    if (!v) return
    setReady(false)
    if (!worn.length) { v.clear(); onPieceRoot?.(null); return }
    setLoading(true)
    void (async () => {
      try {
        const models = await Promise.all(worn.map(async (w) => ({
          w,
          m: await modelGlb(w.ydd, w.ytd),
          tex: w.png ? { png: w.png, dds: null, error: null, info: null } : w.ytd ? await diffuse(w.ytd) : null,
        })))
        const texErrors = models.map((x) => x.tex?.error).filter(Boolean)
        setTexError(texErrors.length ? String(texErrors[0]) : null)
        if (cancelled) return
        let roots: THREE.Object3D[]
        let pieceStart = 0
        if (onBody) {
          // Braços: manga longa → só mãos; curta → manga curta; regata → completo (ou o que o usuário escolher).
          const top = [...models].reverse().find((x) => x.w.slot === 'jbib') ?? [...models].reverse().find((x) => x.w.slot === 'accs' || x.w.slot === 'task')
          const style = arms !== 'auto' ? arms : top ? autoArms(top.m.glb, await fullArmsGlb(gender).catch(() => null)) : 'full'
          setArmsUsed(style)
          const body = await loadBody(gender, style).catch(() => null)
          if (cancelled) return
          setNoBody(!body)
          const hide = new Set(worn.map((w) => coveredBody(w.slot)).filter(Boolean))
          const parts = (body ?? []).filter((b) => !hide.has(b.slot))
          v.bodyTextured = false
          roots = await v.loadOnBody(parts.map((b) => ({ glb: b.glb, yUp: b.yUp })), models.map((x) => ({ glb: x.m.glb, yUp: x.m.yUp, anchor: SLOT_ANCHOR[x.w.slot] ?? { y: 0.6, h: 0.3 } })))
          pieceStart = parts.length
        } else {
          // Isolado: a última peça escolhida, sozinha.
          const last = models[models.length - 1]!
          roots = [await v.loadGlb(last.m.glb, last.m.yUp)]
          models.splice(0, models.length - 1)
        }
        models.forEach((x, i) => {
          const r = roots[pieceStart + i]
          if (!r || !x.tex) return
          if (x.tex.png) v.setTexture(x.tex.png, r)
          else if (x.tex.dds) v.setTextureDds(x.tex.dds, r)
        })
        onPieceRoot?.(roots[roots.length - 1] ?? null)
        setReady(true)
      } catch (e) {
        if (!cancelled) setMsg(errorMessage(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [wornKey, onBody, gender, arms]) // eslint-disable-line react-hooks/exhaustive-deps

  const view = (k: 'front' | 'back' | 'side') => {
    const v = viewer.current
    if (!v) return
    setSpin(false)
    if (k === 'side') v.setSide()
    else v.setView(k === 'front' ? 0 : 180)
  }
  const print = async () => {
    const v = viewer.current
    if (!v) return
    setSpin(false)
    await new Promise((r) => requestAnimationFrame(r))
    try {
      const png = await v.capture()
      setMsg(`Print salvo em ${await api.saveExport('vellum_print.zip', zip([{ path: 'vellum_print.png', data: png }]))}`)
    } catch (e) { setMsg(errorMessage(e)) }
  }
  const seg = (on: boolean) => `h-7 whitespace-nowrap px-2.5 text-xs ${on ? 'bg-wine text-sand' : 'text-sand/55 hover:text-sand'}`

  return (
    <section className="flex min-w-[360px] flex-1 flex-col" aria-label="Preview 3D">
      <div className="flex h-10 shrink-0 items-center gap-2 overflow-x-auto whitespace-nowrap border-b border-sand/10 bg-ink-800 px-2 text-xs text-sand/60">
        <span className="hidden shrink-0 font-mono text-[10.5px] uppercase tracking-[0.16em] text-sand/55 min-[1441px]:inline">2 · Ver no personagem</span>
        <div className="flex shrink-0 border border-sand/15" role="group" aria-label="Modo">
          <button type="button" aria-pressed={onBody} onClick={() => setOnBody(true)} className={seg(onBody)}>No Personagem</button>
          <button type="button" aria-pressed={!onBody} onClick={() => setOnBody(false)} className={seg(!onBody)}>Peça Isolada</button>
        </div>
        <button type="button" aria-pressed={spin} onClick={() => setSpin((s) => !s)} className={`${btn} ${spin ? 'border-wine bg-wine/40' : ''}`}>Girar <kbd className="font-mono text-sand/40">Espaço</kbd></button>
        <div className="flex shrink-0 border border-sand/15" role="group" aria-label="Câmera">
          {([['front', 'Frente'], ['back', 'Costas'], ['side', 'Lado']] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => view(k)} className="h-7 px-2 text-xs text-sand/60 hover:text-sand">{l}</button>
          ))}
        </div>
        <label className="flex shrink-0 items-center gap-1.5">Iluminação
          <input type="range" min={0.3} max={2.5} step={0.05} value={light} onChange={(e) => setLight(Number(e.target.value))} aria-label="Iluminação" className="w-20 accent-wine" />
        </label>
        <label className="flex shrink-0 items-center gap-1" title="Cor do personagem (cabeça, tronco, braços, mãos, pernas e pés)">Cor<input type="color" value={mannequin} onChange={(e) => setMannequin(e.target.value)} className="h-5 w-6 cursor-pointer border border-sand/20 bg-black" /></label>
        <label className="flex shrink-0 items-center gap-1" title="Cor de fundo">Fundo<input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-5 w-6 cursor-pointer border border-sand/20 bg-black" /></label>
        <label className="flex shrink-0 items-center gap-1" title="Torso/braços (uppr) do personagem">Braços
          <select value={arms} onChange={(e) => setArms(e.target.value as Arms)} disabled={!onBody} className="h-6 border border-sand/15 bg-black px-1 text-xs text-sand disabled:opacity-30">
            {(Object.keys(ARMS_LABEL) as Arms[]).map((a) => <option key={a} value={a}>{a === 'auto' && armsUsed ? `Auto (${ARMS_LABEL[armsUsed]})` : ARMS_LABEL[a]}</option>)}
          </select>
        </label>
        {toolbarExtra}
        <button type="button" disabled={!ready} onClick={() => void print()} className={`${btn} ml-auto border-wine`}>Print PNG</button>
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div ref={host} className="relative min-w-0 flex-1 bg-vp" />
        {!worn.length ? <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-sand/35">Clique numa peça para vestir · Ctrl + clique para combinar</p> : null}
        {loading ? <span className="absolute right-3 top-3 border border-sand/15 bg-black/80 px-2 py-1 text-[11px] text-sand/70">carregando…</span> : null}
        {noBody && onBody && worn.length ? (
          <p className="absolute left-3 top-3 max-w-sm border border-sand/15 bg-black/85 px-3 py-2 text-[11px] text-sand/70">Manequim provisório. Carregue a Biblioteca original do GTA V para usar o corpo real.</p>
        ) : null}
        {texError && worn.length ? <p className="absolute bottom-3 left-3 max-w-md border border-wine/60 bg-black/85 px-3 py-1.5 text-[11px] text-champagne">Textura não aplicada: {texError}</p> : null}
        {overlay}
      </div>
      <p className="truncate border-t border-sand/10 px-3 py-1 text-[10.5px] text-sand/35">Arrastar gira · scroll zoom · botão do meio move · Shift + meio sobe/desce</p>
    </section>
  )
}
