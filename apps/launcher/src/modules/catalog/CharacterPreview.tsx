// Viewport do personagem: corpo base do GTA (ou manequim) + peças vestidas (Ctrl+clique combina).
// Barra de estúdio: modo, giro, luz, câmeras, cores, respiração e print PNG sem fundo.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { btn, segGroup, segItem } from '../../app/buttons'
import { clearMannequin, getMannequin, saveMannequin, type CustomMannequin } from '../clothing/customMannequin'
import type * as THREE from 'three'
import { api } from '../../api'
import { errorMessage } from '../../messages'
import { zip } from '../../animator/export/zip'
import { MiniViewer } from '../../core/viewport/MiniViewer'
import type { Gender, Slot } from '../clothing/names'
import { ARMS_LABEL, SLOT_ANCHOR, autoArms, coveredBody, fullArmsGlb, hasGameLegs, loadBody, loadLegFrame, type Arms } from '../clothing/body'
import { diffuse, modelGlb } from '../clothing/texture'
import { tr } from '../../i18n'

export type Worn = { id: string; slot: Slot; ydd: Uint8Array; ytd?: Uint8Array; png?: Uint8Array }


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

  // Manequim próprio do usuário (arquivo do PC dele), por gênero.
  const [custom, setCustom] = useState<CustomMannequin | null>(null)
  const [genderTick, setGenderTick] = useState(0)
  // Sem manequim próprio: o masculino usa o oficial do VELLUM (public/models/mannequin_male.obj).
  useEffect(() => {
    let off = false
    void (async () => {
      const own = await getMannequin(gender)
      if (own) { if (!off) setCustom(own); return }
      if (gender !== 'mp_m_freemode_01') { if (!off) setCustom(null); return }
      const res = await fetch(new URL('/models/mannequin_male.obj', window.location.href)).catch(() => null)
      const data = res?.ok ? await res.arrayBuffer() : null
      if (!off) setCustom(data ? { gender, name: 'mannequin_male.obj', kind: 'obj', data } : null)
    })()
    return () => { off = true }
  }, [gender, genderTick])
  const pickMannequin = async (f: File | undefined) => {
    if (!f) return
    try { setCustom(await saveMannequin(gender, f)); setMsg(`Manequim "${f.name}" carregado neste PC.`) } catch (e) { setMsg(errorMessage(e)) }
  }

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
          // Sem .ytd: tenta as texturas embutidas no próprio .ydd.
          tex: w.png ? { png: w.png, dds: null, error: null, info: null } : await diffuse(w.ytd ?? w.ydd).catch(() => null),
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
          const body = custom ? null : await loadBody(gender, style).catch(() => null)
          if (cancelled) return
          setNoBody(!body && !custom)
          const hide = new Set(worn.map((w) => coveredBody(w.slot)).filter(Boolean))
          const parts = (body ?? []).filter((b) => !hide.has(b.slot))
          v.bodyTextured = false
          // Manequim cru: pernas e pés lisos somem quando uma calça ou um sapato de verdade é vestido.
          const frame = await loadLegFrame(gender).catch(() => null)
          if (cancelled) return
          // Pernas e pés do jogo; o masculino (sem o short) ganha o quadril liso. Sem essas peças: pernas lisas geradas.
          const gameLegs = body ? hasGameLegs(body) : false
          const bare = frame && body ? (gameLegs
            ? { frame, legs: false, feet: false, pelvis: false }
            : { frame, legs: !hide.has('lowr'), feet: !hide.has('feet') }) : null
          roots = await v.loadOnBody(parts.map((b) => ({ glb: b.glb, yUp: b.yUp, strip: b.strip })), models.map((x) => ({ glb: x.m.glb, yUp: x.m.yUp, anchor: SLOT_ANCHOR[x.w.slot] ?? { y: 0.6, h: 0.3 } })), bare,
            custom ? { data: custom.data, kind: custom.kind, arms: style, hide: new Set([...hide].filter((x): x is NonNullable<typeof x> => !!x)), toeZ: frame ? frame.footZ - frame.legZ : null } : null)
          pieceStart = parts.length + (custom ? 1 : 0)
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
  }, [wornKey, onBody, gender, arms, custom]) // eslint-disable-line react-hooks/exhaustive-deps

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
      setMsg(`Print salvo em ${await api.saveExport('vellum_print.zip', zip([{ path: 'vellum_print.png', data: png }]), 'raw')}`)
    } catch (e) { setMsg(errorMessage(e)) }
  }

  return (
    <section className="flex min-w-[360px] flex-1 flex-col" aria-label={tr('Preview 3D')}>
      {/* Barra do viewport: sem rolagem horizontal. Grupos fixos à esquerda; luz, cores e braços no
          popover Estúdio; Print à direita. Até 1440px o rótulo do passo some. */}
      <div className="flex h-9 shrink-0 items-center gap-2 overflow-hidden whitespace-nowrap border-b border-sand/10 bg-ink-800 px-2 text-xs text-sand/55">
        <span className="hidden shrink-0 items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55 min-[1441px]:inline-flex">
          <span className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center vl-cut-sm bg-wine font-mono text-[10px] font-medium text-sand">2</span>{tr('Ver no personagem')}</span>
        <div className={segGroup} role="group" aria-label={tr('Modo')}>
          <button type="button" aria-pressed={onBody} onClick={() => setOnBody(true)} className={segItem(onBody)}>{tr('No Personagem')}</button>
          <button type="button" aria-pressed={!onBody} onClick={() => setOnBody(false)} className={segItem(!onBody)}>{tr('Peça Isolada')}</button>
        </div>
        <button type="button" role="switch" aria-checked={spin} onClick={() => setSpin((s) => !s)} title={tr('Girar (Espaço)')} className="inline-flex h-7 shrink-0 items-center gap-1.5 px-1 text-xs text-sand/75 hover:text-sand">
          <span aria-hidden="true" className={`relative h-3 w-6 vl-cut-sm border ${spin ? 'border-wine bg-wine' : 'border-sand/20 bg-ink-900'}`}><span className={`absolute top-[1px] h-2 w-2 bg-sand transition-[left] duration-150 ${spin ? 'left-[13px]' : 'left-[1px]'}`} /></span>
          {tr('Girar')}</button>
        <div className={segGroup} role="group" aria-label={tr('Câmera')}>
          {([['front', 'Frente'], ['back', 'Costas'], ['side', 'Lado']] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => view(k)} className={segItem(false)}>{l}</button>
          ))}
        </div>
        {toolbarExtra}
        <span className="min-w-0 flex-1" />
        <details className="relative shrink-0">
          <summary title={tr('Estúdio: iluminação, cores e braços')} aria-label={tr('Estúdio')} className={`${btn('secondary', 'icon')} cursor-pointer list-none`}>
            <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={1.5}><path d="M2 4h12M2 8h12M2 12h12" /><path d="M5 2.5v3M10 6.5v3M7 10.5v3" /></svg>
          </summary>
          <div className="absolute right-0 top-8 z-30 flex w-64 flex-col gap-2 border border-sand/10 bg-ink-900 p-3 text-xs text-sand/75">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Estúdio')}</p>
            <label className="grid grid-cols-[72px_1fr] items-center gap-2">{tr('Iluminação')}<input type="range" min={0.3} max={2.5} step={0.05} value={light} onChange={(e) => setLight(Number(e.target.value))} aria-label={tr('Iluminação')} className="vl-range" style={{ '--p': `${((light - 0.3) / 2.2) * 100}%` } as unknown as CSSProperties} />
            </label>
            <label className="grid grid-cols-[72px_1fr] items-center gap-2" title={tr('Cor do personagem (cabeça, tronco, braços, mãos, pernas e pés)')}>{tr('Cor')}<input type="color" value={mannequin} onChange={(e) => setMannequin(e.target.value)} className="h-6 w-8 cursor-pointer vl-cut-sm border border-sand/20 bg-ink-800" />
            </label>
            <label className="grid grid-cols-[72px_1fr] items-center gap-2" title={tr('Cor de fundo')}>{tr('Fundo')}<input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-6 w-8 cursor-pointer vl-cut-sm border border-sand/20 bg-ink-800" />
            </label>
            <div className="grid grid-cols-[72px_1fr] items-center gap-2">{tr('Manequim')}<span className="flex min-w-0 items-center gap-1">
                <label className={`${btn()} min-w-0 flex-1 cursor-pointer`} title={tr('Seu corpo .obj ou .glb (fica só neste PC)')}>
                  <span className="truncate">{custom ? custom.name : tr('Carregar .obj/.glb')}</span>
                  <input type="file" accept=".obj,.glb" className="hidden" onChange={(e) => { void pickMannequin(e.target.files?.[0]); e.target.value = '' }} />
                </label>
                {custom && custom.name !== 'mannequin_male.obj' ? <button type="button" className={btn('secondary', 'icon')} title={tr('Voltar ao manequim padrão')} aria-label={tr('Voltar ao manequim padrão')} onClick={() => void clearMannequin(gender).then(() => getMannequin(gender)).then(() => setGenderTick((t) => t + 1))}>×</button> : null}
              </span>
            </div>
            <label className="grid grid-cols-[72px_1fr] items-center gap-2" title={tr('Torso/braços (uppr) do personagem')}>{tr('Braços')}<select value={arms} onChange={(e) => setArms(e.target.value as Arms)} disabled={!onBody} className="h-7 vl-cut-sm border border-sand/20 bg-ink-800 px-2 text-xs text-sand disabled:opacity-40">
                {(Object.keys(ARMS_LABEL) as Arms[]).map((a) => <option key={a} value={a}>{a === 'auto' && armsUsed ? `Auto (${ARMS_LABEL[armsUsed]})` : ARMS_LABEL[a]}</option>)}
              </select>
            </label>
          </div>
        </details>
        <button type="button" disabled={!ready} onClick={() => void print()} title={tr('Print PNG (sem fundo)')} aria-label={tr('Print PNG')} className={btn('secondary', 'icon')}>
          <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={1.5}><path d="M2 5h3l1-2h4l1 2h3v8H2z" /><circle cx="8" cy="9" r="2.5" /></svg>
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div ref={host} className="relative min-w-0 flex-1 bg-vp" />
        {!worn.length ? <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-sand/35">{tr('Clique numa peça para vestir · Ctrl + clique para combinar')}</p> : null}
        {loading ? <span className="absolute right-3 top-3 vl-cut-sm border border-sand/20 bg-ink-800/80 px-2 py-1 text-[11px] text-sand/75">{tr('carregando…')}</span> : null}
        {noBody && onBody && worn.length ? (
          <p className="absolute left-3 top-3 max-w-sm vl-cut-sm border border-sand/20 bg-ink-800/85 px-3 py-2 text-[11px] text-sand/75">{tr('Manequim provisório. Carregue a Biblioteca original do GTA V para usar o corpo real.')}</p>
        ) : null}
        {texError && worn.length ? <p className="absolute bottom-3 left-3 max-w-md border border-wine-hover bg-ink-900 px-3 py-1.5 text-[11px] text-sand shadow-[inset_2px_0_0_#FFFFFF]">{tr('Textura não aplicada:')}{' '}{texError}</p> : null}
        {overlay}
      </div>
      <p className="truncate border-t border-sand/10 px-3 py-1 text-[10px] text-sand/35">{tr('Arrastar gira · scroll zoom · botão do meio move · Shift + meio sobe/desce')}</p>
    </section>
  )
}
