// Gun Animator: abrir a arma, animar peças, empilhar efeitos e configurar a arma, com prévia em tempo real.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { api } from '../api'
import { Colors, Icon, ICONS, Label, Num, Pick, Section, Segmented, Slider, SmallButton, Text, Toggle } from './controls'
import { Stage, type ModelInfo, type PreviewState, type RenderMode, type VertexEditState, type ViewOptions } from './engine'
import { PICTURES, pictureThumb } from './pictures'
import { ExportDialog } from './export/ExportDialog'
import { TimelinePanel } from './TimelinePanel'
import { Outliner } from './Outliner'
import { attachmentFiles, effectImages, effectModels, modelStore, projectStore } from './store'
import { readWeaponModel } from './openModel'
import { errorMessage } from '../messages'
import { pushRecent } from '../app/recent'
import {
  ATTACHMENT_KINDS, BASE_WEAPONS, GTA_BONES, LOOP_MOTIONS, MOTION_LABEL, newAttachment, newEffect, newMotion,
  type Anchor, type Attachment, type AttachmentKind, type Effect, type EffectKind, type Motion, type PartConfig, type PivotPreset, type Project,
} from './types'
import { tr } from '../i18n'

type Tab = 'animate' | 'weapon' | 'attach' | 'effects' | 'glow'
type Placing = { kind: 'effect'; id: string } | { kind: 'attach'; id: string } | { kind: 'pivot'; mesh: string } | null

// Gun Animator: só animação. Arma e Export: configurar e exportar (puxa as animações do Gun Animator).
const ANIMATOR_TABS: Array<[Tab, string]> = [['animate', tr('Animar peças')]]
const WEAPON_TABS: Array<[Tab, string]> = [['weapon', 'Arma'], ['attach', 'Anexos'], ['effects', 'Efeitos']]
const STATES: Array<[PreviewState, string]> = [['walk', 'Andar'], ['sprint', 'Correr'], ['turn', 'Virar'], ['aim', 'Mirar'], ['fire', 'Atirar'], ['reload', 'Recarregar'], ['jolt', 'Tranco']]

function download(name: string, text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

function downloadGlb(name: string, data: ArrayBuffer) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

const RENDER_MODES: Array<[RenderMode, string]> = [
  ['solid', 'Sólido'],
  ['material', 'Material'],
  ['wireframe', 'Wire'],
]

function saveProject(project: Project) {
  const name = `${project.weapon.code.toLowerCase() || 'arma'}.vellum`
  const body = JSON.stringify(project, null, 2)
  download(name, body)
  pushRecent({ name, tool: 'animator', route: 'animator', body })
}

export function GunAnimator({ active = true, focus = 'animate' }: { active?: boolean; focus?: 'animate' | 'weapon' }) {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const project = useSyncExternalStore(projectStore.subscribe, projectStore.get)
  const setProject = projectStore.set
  const [info, setInfo] = useState<ModelInfo | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>(focus)
  const [view, setView] = useState<ViewOptions>({ partColours: false, grid: true, partsOnly: false, sockets: false })
  const [renderMode, setRenderMode] = useState<RenderMode>('material')
  const [vertexEditMode, setVertexEditMode] = useState(false)
  const [selAttach, setSelAttach] = useState<string | null>(null)
  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate' | 'scale'>('translate')
  const [hiddenAttach, setHiddenAttach] = useState<ReadonlySet<string>>(new Set())
  const [transformMode, setTransformMode] = useState<'translate' | 'rotate' | 'scale'>('translate')
  const [vertexEditState, setVertexEditState] = useState<VertexEditState>({ count: 0, mesh: null, canUndo: false, canRedo: false })
  const [mode, setMode] = useState<'edit' | 'preview'>('edit')
  const [state, setState] = useState<PreviewState>('idle')
  const [placing, setPlacing] = useState<Placing>(null)
  const [error, setError] = useState<string | null>(null)
  const [openEffect, setOpenEffect] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const placingRef = useRef<Placing>(null)
  placingRef.current = placing

  const update = useCallback((fn: (p: Project) => Project) => projectStore.set(fn(projectStore.get())), [])

  useEffect(() => {
    if (!host.current) return
    const s = new Stage(host.current)
    stage.current = s
    s.onVertexEditChange = (next) => {
      setVertexEditState(next)
      setSelected(next.mesh)
    }
    return () => s.dispose()
  }, [])

  useEffect(() => {
    if (active) setTab(focus)
  }, [active, focus])
  useEffect(() => {
    stage.current?.applyProject(project)
  }, [project])
  useEffect(() => stage.current?.setView(view), [view])
  useEffect(() => stage.current?.setRenderMode(renderMode), [renderMode])
  useEffect(() => {
    const ok = stage.current?.setVertexEditMode(vertexEditMode)
    if (vertexEditMode && ok === false) setVertexEditMode(false)
  }, [vertexEditMode, info])
  useEffect(() => stage.current?.setVertexTransformMode(transformMode), [transformMode])
  useEffect(() => stage.current?.setPreview(mode === 'preview' ? state : 'idle'), [mode, state])
  useEffect(() => stage.current?.setSelected(selected), [selected])
  // Gizmo do anexo selecionado (fica fora do Edit Mode de vértices).
  useEffect(() => {
    stage.current?.setAttachmentGizmo(selAttach && !vertexEditMode ? selAttach : null, gizmoMode)
  }, [selAttach, gizmoMode, vertexEditMode, project.attachments])
  useEffect(() => {
    for (const a of project.attachments ?? []) stage.current?.setAttachmentVisible(a.id, !hiddenAttach.has(a.id))
  }, [hiddenAttach, project.attachments])
  // G mover, R girar, S escalar, Esc solta o anexo.
  useEffect(() => {
    if (!active || !selAttach || vertexEditMode) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target
      if (el instanceof HTMLElement && (el.isContentEditable || el.matches('input,textarea,select'))) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'g') setGizmoMode('translate')
      else if (k === 'r') setGizmoMode('rotate')
      else if (k === 's') setGizmoMode('scale')
      else if (k === 'escape') setSelAttach(null)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, selAttach, vertexEditMode])
  useEffect(() => stage.current?.setActive(active), [active])

  useEffect(() => {
    const s = stage.current
    if (!s) return
    s.onPick = (hit) => {
      const pl = placingRef.current
      if (pl && hit) {
        if (pl.kind === 'attach') {
          update((p) => ({ ...p, attachments: (p.attachments ?? []).map((a) => (a.id === pl.id ? { ...a, at: hit.point } : a)) }))
        } else if (pl.kind === 'effect') {
          update((p) => ({ ...p, effects: p.effects.map((e) => (e.id === pl.id ? { ...e, anchor: { kind: 'point', at: hit.point } } : e)) }))
        } else {
          update((p) => ({ ...p, parts: p.parts.map((x) => (x.mesh === pl.mesh ? { ...x, pivotPreset: 'custom', pivot: hit.point } : x)) }))
        }
        setPlacing(null)
        return
      }
      setSelected(hit?.mesh ?? null)
    }
  }, [update])

  // Ctrl+S salva o projeto.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!active || !(e.ctrlKey || e.metaKey)) return
      const target = e.target
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input,textarea,select'))) return
      if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        saveProject(project)
      } else if (stage.current?.isVertexEditMode() && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) stage.current.redoVertices()
        else stage.current.undoVertices()
      } else if (stage.current?.isVertexEditMode() && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        stage.current.redoVertices()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, project])

  const openGun = async (file: File) => {
    setError(null)
    setVertexEditMode(false)
    try {
      const m = await readWeaponModel(file)
      const i = await stage.current!.load(m.buffer.slice(0), m.glbName)
      loadedModel.current = { name: m.name, buffer: m.buffer }
      modelStore.set(loadedModel.current)
      setInfo(i)
      setSelected(null)
      setVertexEditState(stage.current?.vertexEditState() ?? { count: 0, mesh: null, canUndo: false, canRedo: false })
      update((p) => ({ ...p, model: m.name }))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  // Arma aberta em outra tela (Texturas): carrega aqui também, sem abrir o arquivo de novo.
  const loadedModel = useRef<{ name: string; buffer: ArrayBuffer } | null>(null)
  useEffect(() => {
    const off = modelStore.subscribe(() => {
      const m = modelStore.get()
      if (!m || m === loadedModel.current || !stage.current) return
      loadedModel.current = m
      void stage.current.load(m.buffer.slice(0), m.name).then((i) => {
        setInfo(i)
        setSelected(null)
        setVertexEditState(stage.current?.vertexEditState() ?? { count: 0, mesh: null, canUndo: false, canRedo: false })
      }).catch(() => setError(tr('Não foi possível abrir a arma aberta na outra tela.')))
    })
    return () => { off() }
  }, [])

  const openProject = async (file: File) => {
    try {
      const p = JSON.parse(await file.text()) as Project
      if (p.version !== 1 || !p.weapon || !Array.isArray(p.parts) || !Array.isArray(p.effects)) throw new Error()
      setProject(p)
      pushRecent({ name: file.name, tool: 'animator', route: 'animator', body: JSON.stringify(p) })
      if (p.model && p.model !== info?.name) setError(`Projeto aberto. Abra também a arma "${p.model}" para ver as animações nela.`)
    } catch {
      setError(tr('Arquivo de projeto inválido.'))
    }
  }

  const part = selected ? project.parts.find((p) => p.mesh === selected) : undefined
  const setPart = (mesh: string, fn: (p: PartConfig) => PartConfig) =>
    update((p) => ({ ...p, parts: p.parts.map((x) => (x.mesh === mesh ? fn(x) : x)) }))
  const addPart = (mesh: string) =>
    update((p) => (p.parts.some((x) => x.mesh === mesh) ? p : { ...p, parts: [...p.parts, { mesh, pivotPreset: 'centre', pivot: [0, 0, 0], motions: [], glow: null }] }))
  const setEffect = (id: string, fn: (e: Effect) => Effect) => update((p) => ({ ...p, effects: p.effects.map((e) => (e.id === id ? fn(e) : e)) }))
  const changeRenderMode = (next: RenderMode) => {
    if (next === 'bones' && !stage.current?.hasRigging()) {
      setError(tr('O modelo aberto não contém bones para exibir.'))
      return
    }
    setError(null)
    setRenderMode(next)
  }
  const exportEditedModel = async () => {
    setError(null)
    try {
      const data = await stage.current?.exportGlb()
      if (!data) throw new Error('O viewport ainda não está pronto.')
      const name = `${project.weapon.code.toLowerCase() || 'arma'}.glb`
      downloadGlb(name, data)
      loadedModel.current = { name, buffer: data.slice(0) }
      modelStore.set(loadedModel.current)
      setInfo((current) => current ? { ...current, name } : current)
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('Não foi possível exportar o modelo.'))
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* Topo */}
      <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-sand/10 bg-ink-900 px-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <p className="shrink-0 whitespace-nowrap text-sm font-semibold text-sand">{focus === 'weapon' ? tr('Arma e Export') : tr('Gun Animator')}</p>
          {info ? (
            <p className="min-w-0 truncate font-mono text-[11px] tabular-nums text-sand/55" title={info.name}>
              {info.name} · {info.triangles.toLocaleString('pt-BR')} {' '}{tr('triângulos ·')}{' '}{info.materials} {' '}{tr('materiais ·')}{' '}{info.parts.length} {' '}{tr('peças')}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
          <FileButton label={tr('Abrir arma')} accept=".glb,.gltf,.fbx,.obj,.ydr,.ytd" onFile={openGun} icon={ICONS.open} />
          <FileButton label={tr('Abrir projeto')} accept=".vellum,.json" onFile={openProject} icon={ICONS.project} />
          <SmallButton onClick={() => saveProject(project)} icon={<Icon d={ICONS.save} />}>{tr('Salvar · Ctrl+S')}</SmallButton>
          <SmallButton onClick={() => void exportEditedModel()} disabled={!info} icon={<Icon d={ICONS.export} />}>{tr('Exportar GLB')}</SmallButton>
          {focus === 'weapon' ? (
            <SmallButton tone="primary" onClick={() => setExporting(true)} title={tr('Leva junto tudo o que foi animado no Gun Animator')}>{tr('Exportar arma + animações')}</SmallButton>
          ) : null}
        </div>
      </header>

      {exporting ? <ExportDialog project={project} pivots={() => stage.current?.partPivots() ?? {}} onClose={() => setExporting(false)} /> : null}
      <div className="flex min-h-0 flex-1">
        {/* Peças */}
        <aside className="flex w-[clamp(208px,14vw,288px)] shrink-0 flex-col overflow-y-auto border-r border-sand/10 bg-ink-900">
          <Section title={tr('Peças animadas')} hint={tr('Escolha uma peça no modelo e clique em Animar peça.')}>
            {project.parts.length === 0 ? <p className="text-xs text-sand/35">{tr('Nenhuma ainda.')}</p> : null}
            {project.parts.map((p) => (
              <button key={p.mesh} type="button" onClick={() => { setSelected(p.mesh); if (focus === 'animate') setTab('animate') }}
                className={`truncate vl-cut-sm px-2 py-1 text-left font-mono text-[11px] ${selected === p.mesh ? 'bg-wine/30 text-sand' : 'text-sand/75 hover:bg-sand/5'}`}>
                {p.mesh} <span className="text-sand/35">· {p.motions.length}</span>
              </button>
            ))}
          </Section>
          <Outliner
            model={info?.name ?? null}
            bones={info ? stage.current?.boneNames() ?? [] : []}
            parts={info?.parts ?? []}
            animated={new Set(project.parts.map((p) => p.mesh))}
            attachments={project.attachments ?? []}
            selectedPart={selected}
            selectedAttach={selAttach}
            hidden={hiddenAttach}
            onSelectPart={(m) => { setSelAttach(null); setSelected(m) }}
            onSelectAttach={setSelAttach}
            onRename={(id, name) => update((p) => ({ ...p, attachments: (p.attachments ?? []).map((a) => (a.id === id ? { ...a, name } : a)) }))}
            onBone={(id, bone) => update((p) => ({ ...p, attachments: (p.attachments ?? []).map((a) => (a.id === id ? { ...a, bone } : a)) }))}
            onToggleHidden={(id) => setHiddenAttach((h) => { const n = new Set(h); if (n.has(id)) n.delete(id); else n.add(id); return n })}
          />
        </aside>

        {/* Viewport */}
        <div className="relative min-w-0 flex-1">
          <div ref={host} className="absolute inset-0" />
          {!info ? (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="flex flex-col items-center gap-2 vl-cut-sm border border-dashed border-sand/20 bg-ink-900 px-6 py-5 text-center">
                <p className="text-base font-semibold text-sand">{tr('Comece abrindo uma arma')}</p>
                <p className="max-w-xs text-sm text-sand/55">{tr('Abra um modelo .glb, .gltf, .fbx ou .obj. Para editar vértices, use .glb ou glTF autocontido.')}</p>
              </div>
            </div>
          ) : null}
          <div className="absolute left-3 top-3 flex items-center gap-2">
            {mode === 'preview' ? <span className="vl-cut-sm border border-wine bg-wine/40 px-2 py-0.5 text-[11px] text-sand">{tr('Prévia ao vivo · arraste para girar a câmera')}</span> : null}
            {selAttach && !vertexEditMode ? (
              <span className="inline-flex h-7 shrink-0 vl-cut-sm border border-sand/20 bg-ink-800 text-[11px]" role="group" aria-label={tr('Gizmo do anexo')}>
                {([['translate', 'G', 'Mover (G)'], ['rotate', 'R', 'Girar (R)'], ['scale', 'S', 'Escalar (S)']] as const).map(([m, l, tip]) => (
                  <button key={m} type="button" onClick={() => setGizmoMode(m)} aria-pressed={gizmoMode === m} title={tip}
                    className={`h-7 whitespace-nowrap px-2.5 font-mono ${gizmoMode === m ? 'bg-wine/[0.18] text-sand shadow-[inset_0_-1px_0_#FFFFFF]' : 'text-sand/55 hover:text-sand'}`}>{l}</button>
                ))}
              </span>
            ) : null}
            {placing ? <span className="vl-cut-sm border border-sand/20 bg-ink-900 px-2 py-0.5 text-[11px] text-sand">{tr('Clique no modelo para posicionar ·')}{' '}<button type="button" className="underline" onClick={() => setPlacing(null)}>cancelar</button></span> : null}
          </div>
          <div className="absolute right-2 top-2 flex max-w-[90%] flex-col items-end gap-1.5 vl-cut-sm border border-sand/10 bg-ink-900 p-1.5">
            <div className="inline-flex h-7 shrink-0 vl-cut-sm border border-sand/20" role="group" aria-label={tr('Modo de visualização')}>
              {RENDER_MODES.map(([render, label]) => (
                <button
                  key={render}
                  type="button"
                  aria-pressed={renderMode === render}
                  disabled={!info}
                  onClick={() => changeRenderMode(render)}
                  className={`whitespace-nowrap px-2.5 text-xs transition-colors disabled:opacity-40 ${renderMode === render ? 'bg-wine/[0.18] text-sand shadow-[inset_0_-1px_0_#FFFFFF]' : 'text-sand/55 hover:text-sand'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <Toggle
                label={tr('Editar vértices')}
                value={vertexEditMode}
                disabled={!info || !stage.current?.canEditVertices()}
                onChange={(enabled) => {
                  if (enabled) setMode('edit')
                  setVertexEditMode(enabled)
                }}
              />
              <span className="flex items-center gap-3 max-[1440px]:hidden">
                <Toggle label={tr('Cores por peça')} value={view.partColours} onChange={(v) => setView({ ...view, partColours: v })} />
                <Toggle label={tr('Grid')} value={view.grid} onChange={(v) => setView({ ...view, grid: v })} />
                <Toggle label={tr('Só animadas')} value={view.partsOnly} onChange={(v) => setView({ ...view, partsOnly: v })} />
                <Toggle label={tr('Encaixes')} value={!!view.sockets} onChange={(v) => setView({ ...view, sockets: v })} />
              </span>
              {/* Até 1440px os extras do viewport vão para o menu Mais. */}
              <details className="relative min-[1441px]:hidden">
                <summary className="flex h-7 cursor-pointer list-none items-center whitespace-nowrap vl-cut-sm border border-sand/20 px-2.5 text-xs text-sand/75 hover:border-sand/[0.38] hover:text-sand">{tr('Mais')}</summary>
                <div className="absolute right-0 top-8 z-20 flex w-max flex-col gap-2 border border-sand/10 bg-ink-900 p-2">
                  <Toggle label={tr('Cores por peça')} value={view.partColours} onChange={(v) => setView({ ...view, partColours: v })} />
                <Toggle label={tr('Grid')} value={view.grid} onChange={(v) => setView({ ...view, grid: v })} />
                <Toggle label={tr('Só animadas')} value={view.partsOnly} onChange={(v) => setView({ ...view, partsOnly: v })} />
                <Toggle label={tr('Encaixes')} value={!!view.sockets} onChange={(v) => setView({ ...view, sockets: v })} />
                </div>
              </details>
            </div>
            {view.sockets && info ? (
              <p className="flex flex-wrap items-center justify-end gap-1.5 text-[11px] text-sand/55">
                {(stage.current?.socketNames() ?? []).length
                  ? <>{tr('Encaixes:')}{' '}{(stage.current?.socketNames() ?? []).map((n) => <span key={n} className="vl-cut-sm border border-sand/20 px-1 font-mono text-[10px] text-sand">{n}</span>)}</>
                  : tr('Este modelo não tem nós de encaixe do GTA (gun_muzzle, WAPScop, WAPGrip, WAPClip, WAPSupp). Exporte do Sollumz/OpenIV com o esqueleto da arma.')}
              </p>
            ) : null}
            {vertexEditMode ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Segmented
                  value={transformMode}
                  options={[['translate', 'Mover'], ['rotate', 'Rotacionar'], ['scale', 'Escalar']]}
                  onChange={setTransformMode}
                />
                <SmallButton disabled={!vertexEditState.canUndo} onClick={() => stage.current?.undoVertices()}>{tr('Desfazer')}</SmallButton>
                <SmallButton disabled={!vertexEditState.canRedo} onClick={() => stage.current?.redoVertices()}>{tr('Refazer')}</SmallButton>
                <span className="text-xs text-sand/55">{vertexEditState.count} {' '}{tr('vértices')}</span>
                <span className="text-[11px] text-sand/75"><kbd className="font-mono">{tr('Alt')}</kbd> {' '}{tr('+ arrastar gira a câmera')}</span>
                <span className="text-[11px] text-sand/55">{tr('As alterações da malha são salvas no GLB; o projeto .vellum mantém as configurações da arma.')}</span>
              </div>
            ) : null}
            {info && !stage.current?.canEditVertices() ? (
              <p className="text-right text-[11px] text-sand/55">{tr('Edição de vértices disponível em GLB/glTF com posições compatíveis.')}</p>
            ) : null}
          </div>
          {error ? (
            <div role="alert" className="absolute inset-x-3 bottom-16 vl-cut-sm border border-wine bg-ink-900 px-3 py-2 text-sm text-sand">
              {error} <button type="button" className="ml-2 text-sand/55 underline" onClick={() => setError(null)}>fechar</button>
            </div>
          ) : null}
          <div className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 border-t border-sand/10 bg-ink-900 px-2 py-1.5">
            <Segmented value={mode} options={[['edit', 'Editar'], ['preview', '▶ Prévia']]} onChange={(m) => { setMode(m); if (m === 'preview' && state === 'idle') setState('walk') }} />
            <span className="mx-1 h-5 w-px bg-sand/15" />
            {STATES.map(([s, l]) => (
              <button key={s} type="button" disabled={mode !== 'preview'} onClick={() => setState(s)}
                className={`h-7 vl-cut-sm px-2.5 text-xs transition disabled:opacity-30 ${mode === 'preview' && state === s ? 'bg-sand/15 text-sand' : 'text-sand/55 hover:text-sand'}`}>
                {l}
              </button>
            ))}
            <span className="ml-auto" />
            <SmallButton onClick={() => stage.current?.fire()}>{tr('Disparar 1×')}</SmallButton>
          </div>
        </div>

        {/* Painel */}
        <aside className="flex w-[clamp(260px,19vw,340px)] shrink-0 flex-col border-l border-sand/10 bg-ink-900 max-[1240px]:w-[260px]">
          <nav className="flex h-8 shrink-0 overflow-x-auto border-b border-sand/10 [scrollbar-width:none]">
            {(focus === 'weapon' ? WEAPON_TABS : ANIMATOR_TABS).map(([t, l]) => (
              <button key={t} type="button" onClick={() => setTab(t)} aria-selected={tab === t} role="tab"
                className={`shrink-0 whitespace-nowrap px-3 text-xs transition-colors duration-150 ${tab === t ? 'text-sand shadow-[inset_0_-1px_0_#FFFFFF]' : 'text-sand/55 hover:text-sand'}`}>
                {l}
              </button>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === 'animate' && (
              <AnimatePanel selected={selected} part={part} onAdd={addPart} setPart={setPart}
                onPlacePivot={(mesh) => setPlacing({ kind: 'pivot', mesh })}
                onRemove={(mesh) => { update((p) => ({ ...p, parts: p.parts.filter((x) => x.mesh !== mesh) })) }} />
            )}
            {tab === 'weapon' && <WeaponPanel project={project} update={update} />}
            {tab === 'attach' && (
              <AttachPanel project={project} update={update}
                place={(id) => setPlacing({ kind: 'attach', id })}
                setPreview={(id, f) => void stage.current?.setAttachmentPreview(id, f)} />
            )}
            {tab === 'effects' && (
              <EffectsPanel project={project} parts={info?.parts ?? []} open={openEffect} setOpen={setOpenEffect}
                add={(k) => { const e = newEffect(k); update((p) => ({ ...p, effects: [...p.effects, e] })); setOpenEffect(e.id) }}
                remove={(id) => update((p) => ({ ...p, effects: p.effects.filter((e) => e.id !== id) }))}
                setEffect={setEffect}
                place={(id) => setPlacing({ kind: 'effect', id })}
                setImage={(id, img) => { if (img) effectImages.set(id, img); else effectImages.delete(id); stage.current?.setCustomImage(id, img) }}
                setModel={(id, m) => {
                  if (m) effectModels.set(id, m)
                  else effectModels.delete(id)
                  void stage.current?.setEffectModel(id, m?.glb ?? null, m?.name)
                }} />
            )}
            {tab === 'glow' && <GlowPanel selected={selected} part={part} onAdd={addPart} setPart={setPart} />}
          </div>
        </aside>
      </div>
      {focus === 'animate' ? <TimelinePanel project={project} update={update} stage={stage.current} parts={info?.parts ?? []} selected={selected} selectedAttach={selAttach} active={active} onNeedPart={addPart} /> : null}
    </div>
  )
}

function FileButton({ label, accept, onFile, icon }: { label: string; accept: string; onFile: (f: File) => void; icon?: string }) {
  return (
    <label title={label} className={`inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap vl-cut-sm border border-sand/20 bg-ink-900 px-2.5 text-xs font-medium text-sand/75 transition-colors hover:border-sand/[0.38] hover:text-sand ${icon ? 'max-[1440px]:w-7 max-[1440px]:px-0' : ''}`}>
      {icon ? <Icon d={icon} /> : null}
      <span className={icon ? 'max-[1440px]:hidden' : ''}>{label}</span>
      <input type="file" accept={accept} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} />
    </label>
  )
}

// ------------------------------------------------------------------ ANIMAR
function AnimatePanel({ selected, part, onAdd, setPart, onPlacePivot, onRemove }: {
  selected: string | null
  part: PartConfig | undefined
  onAdd: (mesh: string) => void
  setPart: (mesh: string, fn: (p: PartConfig) => PartConfig) => void
  onPlacePivot: (mesh: string) => void
  onRemove: (mesh: string) => void
}) {
  if (!selected) return <Section title={tr('Animar')}><p className="text-sm text-sand/55">{tr('Clique numa peça no modelo (ou na lista à esquerda) para animar.')}</p></Section>
  if (!part) {
    return (
      <Section title={tr('Peça selecionada')}>
        <p className="text-sm text-sand">{selected}</p>
        <SmallButton tone="primary" onClick={() => onAdd(selected)}>{tr('+ Animar peça')}</SmallButton>
      </Section>
    )
  }
  const setMotion = (id: string, fn: (m: Motion) => Motion) => setPart(part.mesh, (p) => ({ ...p, motions: p.motions.map((m) => (m.id === id ? fn(m) : m)) }))
  return (
    <>
      <Section title={tr('Peça')} right={<SmallButton tone="danger" onClick={() => onRemove(part.mesh)}>{tr('Remover')}</SmallButton>}>
        <p className="font-mono text-sm text-sand">{part.mesh}</p>
      </Section>
      <Section title={tr('Pivô')} hint={tr('Ponto em que a peça gira ou se apoia.')}>
        <Segmented<PivotPreset>
          value={part.pivotPreset}
          options={[['centre', 'Centro'], ['top', 'Topo'], ['bottom', 'Base'], ['front', 'Frente'], ['back', 'Trás']]}
          onChange={(v) => setPart(part.mesh, (p) => ({ ...p, pivotPreset: v }))}
        />
        <div className="grid grid-cols-3 gap-2">
          {(['X', 'Y', 'Z'] as const).map((l, i) => (
            <Num key={l} label={l} step={0.001} value={part.pivot[i] ?? 0}
              onChange={(v) => setPart(part.mesh, (p) => { const pv = [...p.pivot] as [number, number, number]; pv[i] = v; return { ...p, pivot: pv, pivotPreset: 'custom' } })} />
          ))}
        </div>
        <SmallButton onClick={() => onPlacePivot(part.mesh)}>{tr('◎ Clicar no modelo para posicionar')}</SmallButton>
      </Section>
      <Section title={tr('Movimentos')} hint={tr('Vários movimentos se somam.')}>
        <div className="grid grid-cols-2 gap-1.5">
          {LOOP_MOTIONS.map((k) => (
            <button key={k} type="button" title={MOTION_LABEL[k].hint}
              onClick={() => setPart(part.mesh, (p) => ({ ...p, motions: [...p.motions, newMotion(k)] }))}
              className="vl-cut-sm border border-sand/10 px-2 py-2 text-left transition hover:border-sand/[0.38] hover:bg-wine/10">
              <p className="text-xs font-semibold text-sand">{MOTION_LABEL[k].name}</p>
              <p className="text-[10px] leading-tight text-sand/35">{MOTION_LABEL[k].hint}</p>
            </button>
          ))}
        </div>
        <p className="text-[10px] text-sand/35">{tr('Peças ligadas (engrenagem, manivela, corrente) chegam na próxima etapa.')}</p>
      </Section>
      {part.motions.map((m) => {
        const rotation = m.kind === 'spin' || m.kind === 'counter-spin'
        const moves = m.kind === 'bob' || m.kind === 'hover' || m.kind === 'shuttle' || m.kind === 'orbit'
        return (
          <Section key={m.id} title={MOTION_LABEL[m.kind].name}
            right={<button type="button" className="text-xs text-sand/35 hover:text-sand" onClick={() => setPart(part.mesh, (p) => ({ ...p, motions: p.motions.filter((x) => x.id !== m.id) }))}>remover</button>}>
            <div className="flex items-center justify-between">
              <Segmented value={m.axis} options={[['x', 'X'], ['y', 'Y'], ['z', 'Z']]} onChange={(v) => setMotion(m.id, (x) => ({ ...x, axis: v }))} />
              <Toggle label={tr('Inverter')} value={m.flip} onChange={(v) => setMotion(m.id, (x) => ({ ...x, flip: v }))} />
            </div>
            <Slider label={rotation ? tr('Velocidade') : m.kind === 'tick' ? 'Cliques por segundo' : 'Ciclos por segundo'} unit={rotation ? '°/s' : '/s'}
              min={rotation ? 0 : 0.05} max={rotation ? 1080 : 6} step={rotation ? 1 : 0.05} value={m.speed} onChange={(v) => setMotion(m.id, (x) => ({ ...x, speed: v }))} />
            {!rotation && m.kind !== 'flip' ? (
              <Slider label={moves ? tr('Distância') : m.kind === 'tick' ? tr('Ângulo por clique') : 'Ângulo'} unit={moves ? ' m' : '°'}
                min={0} max={moves ? 0.3 : 180} step={moves ? 0.001 : 1} value={m.amount} onChange={(v) => setMotion(m.id, (x) => ({ ...x, amount: v }))} />
            ) : null}
            <Pick label={tr('Toca')} value={m.plays} options={[['always', 'Sempre'], ['fire', 'Ao atirar'], ['reload', 'Ao recarregar']]} onChange={(v) => setMotion(m.id, (x) => ({ ...x, plays: v }))} />
          </Section>
        )
      })}
    </>
  )
}

// ------------------------------------------------------------------ ARMA
/**
 * Ponto de partida por classe, perto das armas do jogo (Pistol, SMG, Carbine Rifle, Pump Shotgun,
 * Sniper Rifle). Só preenche os campos: nome e código não mudam; tudo continua editável.
 */
const CLASS_PRESETS: Array<{ id: string; label: string; hint: string; values: Partial<Project['weapon']> }> = [
  { id: 'pistol', label: tr('Pistol'), hint: tr('Semi, pente 12, curto alcance'), values: { basedOn: 'Pistol', sound: 'Pistol', ammo: 'Pistol', damage: 26, headshot: 1.5, impactForce: 30, penetration: 0.05, fireRate: 6, fullAuto: false, magazine: 12, reloadSpeed: 1, maxRange: 120, falloffStart: 40, falloffEnd: 120, falloffLeft: 0.3, spread: 1.5, recoil: 0.25 } },
  { id: 'smg', label: tr('SMG'), hint: tr('Automática, cadência alta, pente 30'), values: { basedOn: 'SMG', sound: 'SMG', ammo: 'SMG', damage: 22, headshot: 1.5, impactForce: 40, penetration: 0.05, fireRate: 13, fullAuto: true, magazine: 30, reloadSpeed: 1, maxRange: 120, falloffStart: 30, falloffEnd: 90, falloffLeft: 0.3, spread: 3, recoil: 0.3 } },
  { id: 'rifle', label: tr('Rifle'), hint: tr('Automática, equilibrada, pente 30'), values: { basedOn: 'Carbine Rifle', sound: 'Carbine Rifle', ammo: 'Rifle', damage: 32, headshot: 1.8, impactForce: 75, penetration: 0.1, fireRate: 10, fullAuto: true, magazine: 30, reloadSpeed: 1, maxRange: 120, falloffStart: 47.5, falloffEnd: 120, falloffLeft: 0.3, spread: 3, recoil: 0.33 } },
  { id: 'shotgun', label: tr('Shotgun'), hint: tr('Bomba, dano alto de perto, pente 8'), values: { basedOn: 'Pump Shotgun', sound: 'Pump Shotgun', ammo: 'Shotgun', damage: 29, headshot: 1.2, impactForce: 100, penetration: 0.05, fireRate: 1.1, fullAuto: false, magazine: 8, reloadSpeed: 1, maxRange: 35, falloffStart: 10, falloffEnd: 35, falloffLeft: 0.2, spread: 6, recoil: 0.6 } },
  { id: 'sniper', label: tr('Sniper'), hint: tr('Ferrolho, dano alto, longo alcance'), values: { basedOn: 'Sniper Rifle', sound: 'Sniper Rifle', ammo: 'Sniper', damage: 101, headshot: 2, impactForce: 150, penetration: 0.3, fireRate: 0.8, fullAuto: false, magazine: 10, reloadSpeed: 1, maxRange: 1000, falloffStart: 500, falloffEnd: 1000, falloffLeft: 0.6, spread: 0.5, recoil: 0.8 } },
]

function WeaponPanel({ project, update }: { project: Project; update: (fn: (p: Project) => Project) => void }) {
  const w = project.weapon
  const set = <K extends keyof typeof w>(k: K, v: (typeof w)[K]) => update((p) => ({ ...p, weapon: { ...p.weapon, [k]: v } }))
  const bars: Array<[string, number]> = [
    ['Dano', w.damage / 100], ['Cadência', w.fireRate / 20], ['Precisão', 1 - w.spread / 10], ['Alcance', w.maxRange / 300], ['Pente', w.magazine / 100],
  ]
  return (
    <>
      <Section title={tr('Arma')}>
        <Text label={tr('Nome (roda de armas e inventário)')} value={w.displayName} onChange={(v) => set('displayName', v)} />
        <Text label={tr('Código (usado para dar a arma)')} mono value={w.code} onChange={(v) => set('code', v.toUpperCase().replace(/[^A-Z0-9_]/g, ''))} />
        <div className="flex flex-col gap-1">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-sand/55">{tr('Preset por classe')}</span>
          <div className="grid grid-cols-5 gap-1">
            {CLASS_PRESETS.map((c) => (
              <button key={c.id} type="button" title={c.hint} onClick={() => update((p) => ({ ...p, weapon: { ...p.weapon, ...c.values } }))}
                className="vl-cut-sm h-7 border border-sand/20 text-[11px] text-sand/75 transition-colors hover:border-sand/60 hover:text-sand">{c.label}</button>
            ))}
          </div>
        </div>
        <Pick label={tr('Baseada em (manuseio, animações, recarga)')} value={w.basedOn} options={BASE_WEAPONS.map((b) => [b, b])} onChange={(v) => set('basedOn', v)} />
        <div className="flex flex-col gap-1.5 vl-cut-sm border border-sand/10 p-3">
          {bars.map(([l, v]) => (
            <div key={l} className="flex items-center gap-2">
              <span className="w-16 font-mono text-[10px] uppercase text-sand/55">{l}</span>
              <div className="h-1.5 flex-1 bg-sand/10"><div className="h-full bg-sand" style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      </Section>
      <Section title={tr('Dano')}>
        <div className="grid grid-cols-2 gap-2">
          <Num label={tr('Dano por bala')} value={w.damage} onChange={(v) => set('damage', v)} />
          <Num label={tr('Mult. headshot')} step={0.1} value={w.headshot} onChange={(v) => set('headshot', v)} />
          <Num label={tr('Força de impacto')} value={w.impactForce} onChange={(v) => set('impactForce', v)} />
          <Num label={tr('Penetração')} step={0.05} value={w.penetration} onChange={(v) => set('penetration', v)} />
        </div>
      </Section>
      <Section title={tr('Disparo')}>
        <div className="grid grid-cols-2 gap-2">
          <Num label={tr('Tiros por segundo')} step={0.5} value={w.fireRate} onChange={(v) => set('fireRate', v)} />
          <Num label={tr('Pente')} value={w.magazine} onChange={(v) => set('magazine', v)} />
          <Num label={tr('Velocidade de recarga')} step={0.1} value={w.reloadSpeed} onChange={(v) => set('reloadSpeed', v)} />
        </div>
        <Toggle label={tr('Automática (segurar para atirar)')} value={w.fullAuto} onChange={(v) => set('fullAuto', v)} />
      </Section>
      <Section title={tr('Alcance')}>
        <div className="grid grid-cols-2 gap-2">
          <Num label={tr('Alcance máx. (m)')} value={w.maxRange} onChange={(v) => set('maxRange', v)} />
          <Num label={tr('Dano cai a partir de (m)')} step={0.5} value={w.falloffStart} onChange={(v) => set('falloffStart', v)} />
          <Num label={tr('Até (m)')} value={w.falloffEnd} onChange={(v) => set('falloffEnd', v)} />
          <Num label={tr('Dano que sobra')} step={0.05} value={w.falloffLeft} onChange={(v) => set('falloffLeft', v)} />
        </div>
      </Section>
      <Section title={tr('Manuseio')}>
        <div className="grid grid-cols-2 gap-2">
          <Num label={tr('Spread')} step={0.1} value={w.spread} onChange={(v) => set('spread', v)} />
          <Num label={tr('Recuo')} step={0.01} value={w.recoil} onChange={(v) => set('recoil', v)} />
        </div>
      </Section>
      <Section title={tr('Munição e som')}>
        <Pick label={tr('Tipo de munição')} value={w.ammo} options={[['Pistol', 'Pistola'], ['SMG', 'SMG'], ['Rifle', 'Fuzil'], ['Shotgun', 'Escopeta'], ['Sniper', 'Sniper']]} onChange={(v) => set('ammo', v)} />
        <Pick label={tr('Som do tiro')} value={w.sound} options={BASE_WEAPONS.map((b) => [b, b])} onChange={(v) => set('sound', v)} />
      </Section>
      <Section title={tr('Direção do cano')} hint={tr('Para onde o cano aponta no seu modelo. Usado pelos traçantes e pelo recuo da prévia.')}>
        <div className="flex items-center justify-between">
          <Segmented value={w.barrel} options={[['x', 'X'], ['y', 'Y'], ['z', 'Z']]} onChange={(v) => set('barrel', v)} />
          <Toggle label={tr('Inverter')} value={w.barrelFlip} onChange={(v) => set('barrelFlip', v)} />
        </div>
      </Section>
      <Section title={tr('Exportar')}><p className="text-xs text-sand/55">{tr('Esses valores viram o weapons.meta ao clicar em Exportar arma.')}</p></Section>
    </>
  )
}

// ------------------------------------------------------------------ EFEITOS
function anchorValue(a: Anchor): string {
  return a.kind === 'gun' ? 'gun' : a.kind === 'part' ? `part:${a.mesh}` : 'point'
}

function EffectsPanel({ project, parts, open, setOpen, add, remove, setEffect, place, setImage, setModel }: {
  project: Project
  parts: string[]
  open: string | null
  setOpen: (id: string | null) => void
  add: (k: EffectKind) => void
  remove: (id: string) => void
  setEffect: (id: string, fn: (e: Effect) => Effect) => void
  place: (id: string) => void
  setImage: (id: string, img: HTMLImageElement | null) => void
  setModel: (id: string, m: { name: string; glb: ArrayBuffer; ydr: Uint8Array | null } | null) => void
}) {
  return (
    <>
      <Section title={tr('Efeitos')} hint={tr('Rastros de luz, imagens e traçantes. Todo jogador perto vê no jogo.')}>
        <div className="flex flex-wrap gap-1.5">
          <SmallButton tone="primary" onClick={() => add('pictures')}>{tr('+ Imagens')}</SmallButton>
          <SmallButton onClick={() => add('trail')}>{tr('+ Rastro')}</SmallButton>
          <SmallButton onClick={() => add('tracers')}>{tr('+ Traçantes')}</SmallButton>
        </div>
      </Section>
      {project.effects.map((e) => (
        <div key={e.id} className="border-b border-sand/10">
          <button type="button" onClick={() => setOpen(open === e.id ? null : e.id)} className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-sand/5">
            <span className="flex items-center gap-2 text-sm text-sand">{e.kind === 'pictures' ? <img src={pictureThumb(e.picture)} alt="" className="size-5" /> : <span className="text-sand">{e.kind === 'trail' ? '〰' : '➶'}</span>}{e.name}</span>
            <span className="font-mono text-xs text-sand/35">{open === e.id ? '−' : '+'}</span>
          </button>
          {open === e.id ? (
            <div className="flex flex-col gap-3 px-4 pb-4">
              <Text label={tr('Nome')} value={e.name} onChange={(v) => setEffect(e.id, (x) => ({ ...x, name: v }))} />
              <Pick label={tr('Começa em')} value={anchorValue(e.anchor)}
                options={[['gun', 'Centro da arma'], ['point', 'Ponto escolhido'], ...parts.map((p): [string, string] => [`part:${p}`, `Peça: ${p}`])]}
                onChange={(v) => setEffect(e.id, (x) => ({ ...x, anchor: v === 'gun' ? { kind: 'gun' } : v === 'point' ? { kind: 'point', at: x.anchor.kind === 'point' ? x.anchor.at : [0, 0, 0] } : { kind: 'part', mesh: v.slice(5) } }))} />
              <SmallButton onClick={() => place(e.id)}>{tr('◎ Clicar no modelo para posicionar')}</SmallButton>
              {e.kind === 'pictures' && <PicturesFields e={e} set={(fn) => setEffect(e.id, (x) => fn(x as typeof e))} setImage={(img) => setImage(e.id, img)} setModel={(m) => setModel(e.id, m)} />}
              {e.kind === 'trail' && (
                <>
                  <Label>{tr('Cores')}</Label>
                  <Colors multi value={e.colors} onChange={(c) => setEffect(e.id, (x) => ({ ...x, colors: c }) as Effect)} />
                  <Slider label={tr('Grossura')} unit=" m" min={0.002} max={0.3} step={0.001} value={e.width} onChange={(v) => setEffect(e.id, (x) => ({ ...x, width: v }) as Effect)} />
                  <Slider label={tr('Duração do rastro')} unit=" s" min={0.05} max={2} value={e.length} onChange={(v) => setEffect(e.id, (x) => ({ ...x, length: v }) as Effect)} />
                </>
              )}
              {e.kind === 'tracers' && (
                <>
                  <Label>{tr('Cores')}</Label>
                  <Colors multi value={e.colors} onChange={(c) => setEffect(e.id, (x) => ({ ...x, colors: c }) as Effect)} />
                  <Slider label={tr('Largura no cano')} unit=" m" min={0.002} max={0.05} step={0.001} value={e.width} onChange={(v) => setEffect(e.id, (x) => ({ ...x, width: v }) as Effect)} />
                  <Slider label={tr('Alcance')} unit=" m" min={10} max={600} step={10} value={e.range} onChange={(v) => setEffect(e.id, (x) => ({ ...x, range: v }) as Effect)} />
                  <Slider label={tr('Velocidade da bala')} unit=" m/s" min={5} max={400} step={5} value={e.bulletSpeed} onChange={(v) => setEffect(e.id, (x) => ({ ...x, bulletSpeed: v }) as Effect)} />
                  <Slider label={tr('Cauda')} min={0.5} max={20} step={0.5} value={e.tail} onChange={(v) => setEffect(e.id, (x) => ({ ...x, tail: v }) as Effect)} />
                </>
              )}
              <SmallButton tone="danger" onClick={() => remove(e.id)}>{tr('Remover efeito')}</SmallButton>
            </div>
          ) : null}
        </div>
      ))}
    </>
  )
}

function PicturesFields({ e, set, setImage, setModel }: {
  e: Extract<Effect, { kind: 'pictures' }>
  set: (fn: (x: Extract<Effect, { kind: 'pictures' }>) => Effect) => void
  setImage: (img: HTMLImageElement | null) => void
  setModel: (m: { name: string; glb: ArrayBuffer; ydr: Uint8Array | null } | null) => void
}) {
  const [modelError, setModelError] = useState<string | null>(null)
  const pickModel = async (f: File) => {
    setModelError(null)
    try {
      if (/\.ydr$/i.test(f.name)) {
        const ydr = new Uint8Array(await f.arrayBuffer())
        const glb = await api.ydrToGlb(ydr)
        setModel({ name: f.name.replace(/\.ydr$/i, '.glb'), glb: glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer, ydr })
      } else {
        setModel({ name: f.name, glb: await f.arrayBuffer(), ydr: null })
      }
      set((x) => ({ ...x, model: f.name, movement: 'circle', modelSpin: x.modelSpin ?? 90, modelAxis: x.modelAxis ?? 'y' }))
    } catch {
      setModelError(tr('Não foi possível abrir esse modelo.'))
    }
  }
  return (
    <>
      <Label>{tr('Objeto 3D no lugar da imagem')}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <label className="cursor-pointer inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap vl-cut-sm border border-sand/20 bg-ink-900 px-2.5 text-xs font-medium text-sand/75 transition-colors hover:border-sand/[0.38] hover:text-sand">
          {e.model ? tr('Trocar objeto 3D') : tr('Abrir .glb / .gltf / .obj / .fbx / .ydr')}
          <input type="file" accept=".glb,.gltf,.obj,.fbx,.ydr" className="hidden" onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void pickModel(f) }} />
        </label>
        {e.model ? <SmallButton onClick={() => { setModel(null); set((x) => ({ ...x, model: null })) }}>{tr('Voltar para imagem')}</SmallButton> : null}
      </div>
      {e.model ? (
        <>
          <p className="font-mono text-[11px] text-sand">{e.model}{/\.ydr$/i.test(e.model) ? '' : tr(' · só na prévia (no jogo precisa de .ydr)')}</p>
          <Slider label={tr('Giro no próprio eixo')} unit="°/s" min={-720} max={720} step={5} value={e.modelSpin ?? 90} onChange={(v) => set((x) => ({ ...x, modelSpin: v }))} />
          <Pick label={tr('Eixo do giro')} value={e.modelAxis ?? 'y'} options={[['x', 'X'], ['y', 'Y'], ['z', 'Z']]} onChange={(v) => set((x) => ({ ...x, modelAxis: v }))} />
          <p className="text-[11px] text-sand/55">{tr('Distância 0 com 1 objeto deixa ele girando parado no ponto. A timeline do Gun Animator também anima este efeito.')}</p>
        </>
      ) : null}
      {modelError ? <p className="text-xs text-sand">{modelError}</p> : null}
      <Label>{tr('Cor (branco mantém as cores da imagem)')}</Label>
      <Colors value={[e.color]} onChange={(c) => set((x) => ({ ...x, color: c[0] ?? '#ffffff' }))} />
      <Label>{tr('Imagem')}</Label>
      <div className="grid grid-cols-6 gap-1">
        {PICTURES.map((p) => (
          <button key={p.id} type="button" title={p.label} onClick={() => { setImage(null); set((x) => ({ ...x, picture: p.id, customImage: null })) }}
            className={`grid aspect-square place-items-center vl-cut-sm border text-lg ${e.picture === p.id && !e.customImage ? 'border-wine bg-wine/[0.18]' : 'border-sand/10 hover:border-sand/[0.38]'}`}>
            <img src={pictureThumb(p.id)} alt="" className="size-7" />
          </button>
        ))}
        <label title={tr('Enviar PNG')} className={`grid aspect-square cursor-pointer place-items-center vl-cut-sm border text-lg text-sand/55 ${e.customImage ? 'border-wine bg-wine/[0.18]' : 'border-dashed border-sand/20 hover:border-sand/[0.38]'}`}>
          +
          <input type="file" accept="image/png" className="hidden" onChange={(ev) => {
            const f = ev.target.files?.[0]
            if (!f) return
            const r = new FileReader()
            r.onload = () => {
              const url = String(r.result)
              const img = new Image()
              img.onload = () => { setImage(img); set((x) => ({ ...x, customImage: url })) }
              img.src = url
            }
            r.readAsDataURL(f)
            ev.target.value = ''
          }} />
        </label>
      </div>
      <Pick label={tr('Movimento')} value={e.movement} options={[['circle', 'Girar em volta da arma'], ['burst', 'Explodir a cada tiro']]} onChange={(v) => set((x) => ({ ...x, movement: v }))} />
      <Slider label={e.movement === 'circle' ? tr('Quantas') : tr('Quantidade por tiro')} min={1} max={30} step={1} value={e.count} onChange={(v) => set((x) => ({ ...x, count: v }))} />
      <Slider label={tr('Tamanho')} unit=" m" min={0.01} max={0.3} step={0.005} value={e.size} onChange={(v) => set((x) => ({ ...x, size: v }))} />
      {e.movement === 'circle' ? (
        <>
          <Slider label={tr('Distância da arma')} unit=" m" min={e.model ? 0 : 0.02} max={1} step={0.005} value={e.distance} onChange={(v) => set((x) => ({ ...x, distance: v }))} />
          <Slider label={tr('Velocidade do círculo')} unit="°/s" min={-360} max={360} step={1} value={e.circleSpeed} onChange={(v) => set((x) => ({ ...x, circleSpeed: v }))} />
          <Slider label={tr('Oscilação')} min={0} max={1} value={e.wobble} onChange={(v) => set((x) => ({ ...x, wobble: v }))} />
          <Slider label={tr('Piscar')} min={0} max={1} value={e.flicker} onChange={(v) => set((x) => ({ ...x, flicker: v }))} />
        </>
      ) : (
        <>
          <Slider label={tr('Espalhar')} unit=" m/s" min={0} max={2} value={e.spread} onChange={(v) => set((x) => ({ ...x, spread: v }))} />
          <Slider label={tr('Duração')} unit=" s" min={0.2} max={6} step={0.1} value={e.lifetime} onChange={(v) => set((x) => ({ ...x, lifetime: v }))} />
          <Slider label={tr('Gravidade')} min={0} max={5} step={0.05} value={e.gravity} onChange={(v) => set((x) => ({ ...x, gravity: v }))} />
        </>
      )}
      <Slider label={tr('Giro da imagem')} unit="°/s" min={-360} max={360} step={1} value={e.spin} onChange={(v) => set((x) => ({ ...x, spin: v }))} />
      <Slider label={tr('Opacidade')} min={0} max={1} value={e.opacity} onChange={(v) => set((x) => ({ ...x, opacity: v }))} />
    </>
  )
}

// ------------------------------------------------------------------ BRILHO
function GlowPanel({ selected, part, onAdd, setPart }: {
  selected: string | null
  part: PartConfig | undefined
  onAdd: (mesh: string) => void
  setPart: (mesh: string, fn: (p: PartConfig) => PartConfig) => void
}) {
  if (!selected) return <Section title={tr('Brilho')}><p className="text-sm text-sand/55">{tr('Selecione uma peça para fazer ela brilhar.')}</p></Section>
  if (!part) return <Section title={tr('Brilho')}><p className="text-sm text-sand">{selected}</p><SmallButton tone="primary" onClick={() => onAdd(selected)}>{tr('+ Usar esta peça')}</SmallButton></Section>
  const glow = part.glow ?? { color: '#FFFFFF', intensity: 0 }
  return (
    <Section title={`Brilho · ${part.mesh}`} hint={tr('Faz a peça emitir luz (emissivo).')}>
      <Colors value={[glow.color]} onChange={(c) => setPart(part.mesh, (p) => ({ ...p, glow: { ...glow, color: c[0] ?? glow.color } }))} />
      <Slider label={tr('Intensidade')} min={0} max={10} step={0.1} value={glow.intensity} onChange={(v) => setPart(part.mesh, (p) => ({ ...p, glow: { ...glow, intensity: v } }))} />
    </Section>
  )
}

// ------------------------------------------------------------------ ANEXOS

function AttachPanel({ project, update, place, setPreview }: {
  project: Project
  update: (fn: (p: Project) => Project) => void
  place: (id: string) => void
  setPreview: (id: string, f: { name: string; buffer: ArrayBuffer } | null) => void
}) {
  const [, force] = useState(0)
  const list = project.attachments ?? []
  const set = (id: string, fn: (a: Attachment) => Attachment) => update((p) => ({ ...p, attachments: (p.attachments ?? []).map((a) => (a.id === id ? fn(a) : a)) }))
  const add = (k: AttachmentKind) => update((p) => ({ ...p, attachments: [...(p.attachments ?? []), newAttachment(k)] }))
  return (
    <>
      <Section title={tr('Anexos')} hint={tr('Supressor, mira, lanterna, carregador... Cada anexo vira um componente da arma no jogo.')}>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(ATTACHMENT_KINDS) as AttachmentKind[]).map((k) => (
            <SmallButton key={k} onClick={() => add(k)}>+ {ATTACHMENT_KINDS[k].label}</SmallButton>
          ))}
        </div>
      </Section>
      {list.map((a) => {
        const files = attachmentFiles.get(a.id) ?? []
        return (
          <Section key={a.id} title={a.name} right={<button type="button" className="text-xs text-sand/35 hover:text-sand" onClick={() => { attachmentFiles.delete(a.id); setPreview(a.id, null); update((p) => ({ ...p, attachments: (p.attachments ?? []).filter((x) => x.id !== a.id) })) }}>remover</button>}>
            <Text label={tr('Nome no jogo')} value={a.name} onChange={(v) => set(a.id, (x) => ({ ...x, name: v }))} />
            <div className="grid grid-cols-2 gap-2">
              <Pick label={tr('Tipo')} value={a.kind} options={(Object.keys(ATTACHMENT_KINDS) as AttachmentKind[]).map((k) => [k, ATTACHMENT_KINDS[k].label])}
                onChange={(v) => set(a.id, (x) => ({ ...x, kind: v, bone: ATTACHMENT_KINDS[v].bone }))} />
              <Pick label={tr('Osso da arma')} value={a.bone} options={GTA_BONES.map((b) => [b, b])} onChange={(v) => set(a.id, (x) => ({ ...x, bone: v }))} />
            </div>
            <Toggle label={tr('Já vem instalado na arma')} value={a.installed} onChange={(v) => set(a.id, (x) => ({ ...x, installed: v }))} />
            <div className="flex flex-col gap-1.5 vl-cut-sm border border-sand/10 p-2.5">
              <span className="text-xs text-sand/55">{tr('Arquivos do jogo (.ydr / .ytd)')}</span>
              {files.length ? files.map((f) => <span key={f.name} className="font-mono text-[11px] text-sand">✓ {f.name}</span>) : <span className="text-[11px] text-sand/35">{tr('Nenhum ainda')}</span>}
              <label className="w-fit cursor-pointer inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap vl-cut-sm border border-sand/20 bg-ink-900 px-2.5 text-xs font-medium text-sand/75 transition-colors hover:border-sand/[0.38] hover:text-sand">
                {tr('Escolher .ydr / .ytd')}<input type="file" multiple accept=".ydr,.ytd" className="hidden" onChange={async (e) => {
                  const picked = Array.from(e.target.files ?? []).filter((f) => /\.(ydr|ytd)$/i.test(f.name))
                  const next = [...files.filter((f) => !picked.some((p) => p.name === f.name))]
                  for (const f of picked) next.push({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })
                  attachmentFiles.set(a.id, next)
                  set(a.id, (x) => ({ ...x, files: next.map((f) => f.name) }))
                  force((n) => n + 1)
                  e.target.value = ''
                }} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <SmallButton onClick={() => place(a.id)}>{tr('◎ Posicionar no modelo')}</SmallButton>
              <label className="cursor-pointer inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap vl-cut-sm border border-sand/20 bg-ink-900 px-2.5 text-xs font-medium text-sand/75 transition-colors hover:border-sand/[0.38] hover:text-sand" title={tr('Para ver o anexo em 3D aqui no launcher')}>
                {a.preview ? tr('Trocar modelo 3D') : tr('Modelo 3D (.glb/.gltf/.obj/.fbx/.ydr)')}
                <input type="file" accept=".glb,.gltf,.fbx,.obj,.ydr" className="hidden" onChange={async (e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (!f) return
                  try {
                    if (/\.ydr$/i.test(f.name)) {
                      const glb = await api.ydrToGlb(new Uint8Array(await f.arrayBuffer()))
                      const name = f.name.replace(/\.ydr$/i, '.glb')
                      setPreview(a.id, { name, buffer: glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer })
                    } else {
                      setPreview(a.id, { name: f.name, buffer: await f.arrayBuffer() })
                    }
                    set(a.id, (x) => ({ ...x, preview: f.name }))
                  } catch {
                    set(a.id, (x) => ({ ...x, preview: null }))
                  }
                }} />
              </label>
            </div>
          </Section>
        )
      })}
      {list.length ? <Section title={tr('Importante')}><p className="text-xs leading-relaxed text-sand/55">{tr('Para o anexo encaixar no jogo, o modelo da arma (.ydr) precisa ter o osso escolhido (ex.: WAPSupp). No Sollumz, crie esses ossos no esqueleto da arma antes de exportar.')}</p></Section> : null}
    </>
  )
}
