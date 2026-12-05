// VELLUM Cloth Studio (padrão grzyClothTool): à esquerda o projeto ou a biblioteca do GTA,
// no centro o personagem (clique veste, Ctrl+clique combina), à direita projeto, variações A/B/C e exportação.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { StepHeader } from '../../ui'
import { btn } from '../../app/buttons'
import type * as THREE from 'three'
import { api, type CatalogEntry, canExport } from '../../api'
import { errorMessage } from '../../messages'
import { drawUv, uvPng, uvTriangles, toObj } from '../../core/export/meshExport'
import { unzip, zip, type ZipEntry } from '../../animator/export/zip'
import { GENDERS, SLOT_LABEL, letter, pad3, parseClothName, validCollection, type Gender, type Slot } from './names'
import { clothStore, drawableNumbers, duplicatePiece, newId, type ClothPiece, type ClothProject } from './store'
import { buildClothResource, ymtSpec } from './resource'
import { diffuseIndex, texturePng, ytdTextures, diffusePng, type TexInfo } from './texture'
import { Gallery } from '../catalog/Gallery'
import { CharacterPreview, type Worn } from '../catalog/CharacterPreview'
import { CostTag, ShieldToggle, TokenCoin, isPro, useTokens } from '../../app/plan'
import { tr } from '../../i18n'

const head = 'font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55'

export function ClothingModule() {
  const project = useSyncExternalStore(clothStore.subscribe, clothStore.get)
  const update = clothStore.update
  const [left, setLeft] = useState<'project' | 'library'>('project')
  const [selId, setSelId] = useState<string | null>(null)
  const [combo, setCombo] = useState<string[]>([])
  const [texIndex, setTexIndex] = useState(0)
  const [library, setLibrary] = useState<Array<{ item: CatalogEntry; ydd: Uint8Array; ytd?: Uint8Array }>>([])
  const [texInfo, setTexInfo] = useState<TexInfo[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const [uvOpen, setUvOpen] = useState(false)
  const [face, setFace] = useState<number | null>(null)
  const [watching, setWatching] = useState<string | null>(null)
  const pro = isPro(useTokens())
  const pieceRoot = useRef<THREE.Object3D | null>(null)
  const uvCanvas = useRef<HTMLCanvasElement>(null)
  const [rootVersion, setRootVersion] = useState(0)

  const numbers = useMemo(() => drawableNumbers(project.pieces), [project.pieces])
  const sel = project.pieces.find((p) => p.id === selId) ?? null
  const tex = sel?.textures[texIndex]
  const collectionOk = validCollection(project.collection)
  const setPiece = (id: string, fn: (p: ClothPiece) => ClothPiece) => update((p) => ({ ...p, pieces: p.pieces.map((x) => (x.id === id ? fn(x) : x)) }))

  // Projeto: clique veste só a peça; Ctrl+clique combina (mesmo slot troca).
  const pickPiece = (p: ClothPiece, ctrl: boolean) => {
    setLibrary([])
    setCombo((c) => {
      if (!ctrl) return []
      const others = c.filter((id) => id !== p.id && project.pieces.find((x) => x.id === id)?.slot !== p.slot)
      return sel && sel.id !== p.id && !others.includes(sel.id) && sel.slot !== p.slot ? [...others, sel.id] : others
    })
    setSelId(p.id)
    setTexIndex(0)
  }

  // Biblioteca do GTA: veste peças originais (para combinar/conferir) e manda para o pack.
  const pickLibrary = async (item: CatalogEntry, ctrl: boolean) => {
    try {
      const ydd = await api.explorer.readFile(item.ydd.path)
      const ytd = item.ytds[0] ? await api.explorer.readFile(item.ytds[0].path).catch(() => undefined) : undefined
      setLibrary((l) => {
        const next = { item, ydd, ytd }
        if (!ctrl) return [next]
        if (l.some((x) => x.item.ydd.path === item.ydd.path)) return l.filter((x) => x.item.ydd.path !== item.ydd.path)
        return [...l.filter((x) => x.item.slot !== item.slot), next]
      })
      if (!ctrl) { setSelId(null); setCombo([]) }
    } catch (e) { setMsg(errorMessage(e)) }
  }

  const addLibraryToPack = async () => {
    const last = library[library.length - 1]
    if (!last) return
    try {
      const textures = await Promise.all(last.item.ytds.map(async (t) => ({ id: newId(), name: t.name, data: await api.explorer.readFile(t.path) })))
      const piece: ClothPiece = { id: newId(), name: `${last.item.slot}_${pad3(last.item.drawable)}`, gender: last.item.gender as Gender, slot: last.item.slot as Slot, ydd: { name: last.item.ydd.name, data: last.ydd }, textures, flags: 0 }
      update((p) => ({ ...p, pieces: [...p.pieces, piece] }))
      setLeft('project')
      setLibrary([])
      setSelId(piece.id)
      setMsg(`${piece.name} entrou no pack.`)
    } catch (e) { setMsg(errorMessage(e)) }
  }

  const worn: Worn[] = library.length
    ? library.map((l) => ({ id: l.item.ydd.path, slot: l.item.slot as Slot, ydd: l.ydd, ytd: l.ytd }))
    : [...combo.map((id) => project.pieces.find((p) => p.id === id)).filter((p): p is ClothPiece => !!p), ...(sel ? [sel] : [])]
      .map((p) => {
        const t = p.id === sel?.id ? p.textures[texIndex] : p.textures[0]
        return { id: p.id, slot: p.slot, ydd: p.ydd.data, ytd: t?.data, png: t?.png }
      })
  const gender = (library[library.length - 1]?.item.gender ?? sel?.gender ?? 'mp_m_freemode_01') as Gender

  useEffect(() => {
    let cancelled = false
    setTexInfo([])
    if (tex?.data) void ytdTextures(tex.data).then((l) => { if (!cancelled) setTexInfo(l) })
    return () => { cancelled = true }
  }, [tex?.data])

  const duplicate = () => {
    if (!sel) return
    const copy = duplicatePiece(sel)
    update((p) => { const i = p.pieces.findIndex((x) => x.id === sel.id); const list = [...p.pieces]; list.splice(i + 1, 0, copy); return { ...p, pieces: list } })
    setSelId(copy.id)
  }
  const moveVariation = (dir: -1 | 1) => {
    if (!sel) return
    const j = texIndex + dir
    setPiece(sel.id, (p) => {
      const list = [...p.textures]
      const a = list[texIndex]
      const b = list[j]
      if (!a || !b) return p
      list[texIndex] = b
      list[j] = a
      return { ...p, textures: list }
    })
    setTexIndex(j)
  }
  const duplicateVariation = () => {
    if (!sel || !tex) return
    setPiece(sel.id, (p) => { const list = [...p.textures]; list.splice(texIndex + 1, 0, { ...tex, id: newId() }); return { ...p, textures: list } })
    setTexIndex(texIndex + 1)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target
      if (el instanceof HTMLElement && el.matches('input,textarea,select')) return
      if (e.ctrlKey && e.key.toLowerCase() === 'j') { e.preventDefault(); duplicate() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const addFiles = async (files: FileList | null) => {
    const list = Array.from(files ?? [])
    const ydds = list.filter((f) => /\.ydd$/i.test(f.name))
    const ytds = list.filter((f) => /\.ytd$/i.test(f.name))
    if (!ydds.length) return setMsg(tr('Escolha o .ydd da peça (pode marcar as .ytd junto).'))
    const added: ClothPiece[] = []
    for (const f of ydds) {
      const parsed = parseClothName(f.name)
      const mine = ytds.filter((t) => { const q = parseClothName(t.name); return parsed && q ? q.slot === parsed.slot && q.drawable === parsed.drawable : ydds.length === 1 })
      added.push({
        id: newId(), name: f.name.replace(/\.ydd$/i, ''), gender: parsed?.gender ?? gender, slot: parsed?.slot ?? 'jbib',
        ydd: { name: f.name, data: new Uint8Array(await f.arrayBuffer()) },
        textures: await Promise.all(mine.sort((a, b) => a.name.localeCompare(b.name)).map(async (t) => ({ id: newId(), name: t.name, data: new Uint8Array(await t.arrayBuffer()) }))),
        flags: 0,
      })
    }
    update((p) => ({ ...p, pieces: [...p.pieces, ...added] }))
    if (added[0]) { setLeft('project'); setLibrary([]); setSelId(added[0].id); setTexIndex(0) }
  }

  const linkFile = async (files: FileList | null) => {
    const f = files?.[0]
    if (!sel || !f) return
    const data = new Uint8Array(await f.arrayBuffer())
    if (tex) setPiece(sel.id, (p) => ({ ...p, textures: p.textures.map((t, i) => (i === texIndex ? { ...t, name: f.name, data, png: undefined } : t)) }))
    else setPiece(sel.id, (p) => ({ ...p, textures: [...p.textures, { id: newId(), name: f.name, data }] }))
  }
  const addVariation = async (files: FileList | null) => {
    if (!sel) return
    const add = await Promise.all(Array.from(files ?? []).filter((f) => /\.ytd$/i.test(f.name)).map(async (f) => ({ id: newId(), name: f.name, data: new Uint8Array(await f.arrayBuffer()) })))
    setPiece(sel.id, (p) => ({ ...p, textures: [...p.textures, ...add] }))
    if (add.length) setTexIndex(sel.textures.length)
  }

  const textureBytes = async (p: ClothPiece, i: number): Promise<Uint8Array> => {
    const t = p.textures[i]
    if (!t) return new Uint8Array()
    if (!t.png) return t.data
    const info = await ytdTextures(t.data)
    // Nome da textura difusa original (o shader da peça procura por ele), não a primeira da lista (pode ser a normal).
    return api.buildYtd([{ name: info[diffuseIndex(info)]?.name ?? t.name.replace(/\.ytd$/i, ''), png: t.png }])
  }

  const exportAddon = async () => {
    if (!(await canExport('cloth'))) return
    if (!collectionOk) return setMsg(tr('Nome do pack inválido: só letras minúsculas e números, começando por letra.'))
    if (!project.pieces.length) return setMsg(tr('Adicione pelo menos uma peça.'))
    try {
      // Cada peça precisa de pelo menos uma .ytd: sem ela o .ymt declara a textura e o jogo mostra a peça sem textura.
      const pieces: ClothPiece[] = []
      const problems: string[] = []
      for (const p of project.pieces) {
        const empty = p.textures.filter((t) => !t.data.length && !t.png).length
        if (empty) { problems.push(`${p.name}: ${empty} textura(s) vazia(s)`); continue }
        let textures = p.textures
        if (!textures.length) {
          // Textura embutida no .ydd (comum em roupa do Blender): vira a .ytd da variação "a".
          const list = await ytdTextures(p.ydd.data).catch(() => [] as TexInfo[])
          const i = diffuseIndex(list)
          const png = list.length ? await texturePng(p.ydd.data, i, list) : null
          if (png) textures = [{ id: newId(), name: `${list[i]!.name}.ytd`, data: await api.buildYtd([{ name: list[i]!.name, png }]) }]
        }
        if (!textures.length) { problems.push(`${p.name}: sem textura (.ytd) — vincule a .ytd da peça`); continue }
        pieces.push({ ...p, textures })
      }
      if (problems.length) return setMsg(`Exportação bloqueada: ${problems.join('; ')}.`)
      const ready = new Map<string, Uint8Array>()
      for (const p of pieces) for (let i = 0; i < p.textures.length; i++) {
        const bytes = await textureBytes(p, i)
        if (!bytes.length) return setMsg(`Exportação bloqueada: ${p.name}: a textura ${i + 1} ficou vazia.`)
        ready.set(`${p.id}:${i}`, bytes)
      }
      const ymts = new Map<Gender, Uint8Array>()
      const ymtErrors: string[] = []
      for (const [g] of GENDERS) {
        const spec = ymtSpec(pieces, g)
        if (!spec.length) continue
        try { ymts.set(g, await api.cw.ymt(project.collection, spec)) } catch (e) { ymtErrors.push(errorMessage(e)) }
      }
      // Sem o .ymt o FiveM não registra as peças: não exporta pacote quebrado.
      if (ymtErrors.length) return setMsg(`Exportação bloqueada: o .ymt da coleção falhou (${ymtErrors[0]}).`)
      const files = buildClothResource(pieces, project.collection, (p, i) => ready.get(`${p.id}:${i}`) ?? new Uint8Array(), ymts)
      const where = await api.saveExport(`${project.collection}.zip`, zip(files), 'cloth')
      setMsg(`Add-on salvo em ${where} (fxmanifest, .meta, .ymt e stream/).`)
    } catch (e) { setMsg(errorMessage(e)) }
  }

  const exportTexture = async () => {
    if (!(await canExport('texture'))) return
    if (!tex) return
    const png = tex.png ?? await diffusePng(tex.data)
    if (!png) return setMsg(tr('Não foi possível ler essa textura.'))
    const base = tex.name.replace(/\.ytd$/i, '')
    try { setMsg(`Salvo em ${await api.saveExport(`${base}.zip`, zip([{ path: `${base}.png`, data: png }, { path: tex.name, data: tex.data }]), 'texture')}`) } catch (e) { setMsg(errorMessage(e)) }
  }
  const exportUv = async () => {
    if (!(await canExport('texture'))) return
    const r = pieceRoot.current
    if (!sel || !r) return
    try { setMsg(`Salvo em ${await api.saveExport(`${sel.name}_uv.zip`, zip([{ path: `${sel.name}_uv.png`, data: await uvPng(r, 4096) }]), 'texture')}`) } catch (e) { setMsg(errorMessage(e)) }
  }
  const exportObj = async () => {
    if (!(await canExport('cloth'))) return
    const r = pieceRoot.current
    if (!sel || !r) return
    const { obj, mtl } = toObj(r, sel.name)
    const entries: ZipEntry[] = [{ path: `${sel.name}.obj`, data: obj }, { path: `${sel.name}.mtl`, data: mtl }]
    const png = tex ? tex.png ?? await diffusePng(tex.data) : null
    if (png) entries.push({ path: `${sel.name}_diff.png`, data: png })
    try { setMsg(`Salvo em ${await api.saveExport(`${sel.name}_obj.zip`, zip(entries), 'cloth')}`) } catch (e) { setMsg(errorMessage(e)) }
  }

  // Editar PSD / textura: abre no editor padrão com a camada UV; cada Ctrl+S volta para o 3D.
  const editTexture = async () => {
    const r = pieceRoot.current
    if (!sel || !tex || !r) return
    try {
      const base = `${sel.slot}_${sel.id}_${letter(texIndex)}`
      const png = tex.png ?? await texturePng(tex.data, diffuseIndex(texInfo), texInfo)
      if (!png) throw new Error('textura')
      await api.explorer.openForEdit(`${base}_uv`, await uvPng(r, 2048))
      setWatching(await api.explorer.openForEdit(base, png))
      setMsg(`Abrimos a textura e o ${base}_uv.png. Coloque o UV como camada por cima; cada Ctrl+S atualiza o 3D.`)
    } catch (e) { setMsg(errorMessage(e)) }
  }
  useEffect(() => {
    if (!watching || !sel) return
    const id = sel.id
    const index = texIndex
    let last = 0
    let stop = false
    const tick = async () => {
      try {
        const m = await api.explorer.modified(watching)
        if (last && m !== last) {
          const png = await api.explorer.readFile(watching)
          setPiece(id, (p) => ({ ...p, textures: p.textures.map((t, i) => (i === index ? { ...t, png } : t)) }))
        }
        last = m
      } catch { /* espera o arquivo voltar */ }
      if (!stop) setTimeout(() => void tick(), 1000)
    }
    void tick()
    return () => { stop = true }
  }, [watching]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (uvOpen && uvCanvas.current) drawUv(uvCanvas.current, pieceRoot.current ? uvTriangles(pieceRoot.current) : [], { size: 1024, highlight: face === null ? undefined : new Set([face]) })
  }, [uvOpen, face, rootVersion])

  const saveProject = async () => {
    const meta = { version: 1, collection: project.collection, pieces: project.pieces.map((p) => ({ ...p, ydd: { name: p.ydd.name }, textures: p.textures.map((t) => ({ id: t.id, name: t.name, edited: !!t.png })) })) }
    const files: ZipEntry[] = [{ path: 'projeto.json', data: JSON.stringify(meta, null, 2) }]
    for (const p of project.pieces) {
      files.push({ path: `${p.id}/${p.ydd.name}`, data: p.ydd.data })
      for (const t of p.textures) {
        files.push({ path: `${p.id}/${t.id}.ytd`, data: t.data })
        if (t.png) files.push({ path: `${p.id}/${t.id}.png`, data: t.png })
      }
    }
    try { setMsg(`Projeto salvo em ${await api.saveExport(`${project.collection}_projeto.zip`, zip(files), 'project')}`) } catch (e) { setMsg(errorMessage(e)) }
  }
  const openProject = async (f: File) => {
    try {
      const files = unzip(new Uint8Array(await f.arrayBuffer()))
      const raw = files.get('projeto.json')
      if (!raw) throw new Error()
      const meta = JSON.parse(new TextDecoder().decode(raw)) as { collection: string; pieces: Array<Omit<ClothPiece, 'ydd' | 'textures'> & { ydd: { name: string }; textures: Array<{ id: string; name: string; edited: boolean }> }> }
      const pieces: ClothPiece[] = meta.pieces.map((p) => ({
        ...p,
        ydd: { name: p.ydd.name, data: files.get(`${p.id}/${p.ydd.name}`) ?? new Uint8Array() },
        textures: p.textures.map((t) => ({ id: t.id, name: t.name, data: files.get(`${p.id}/${t.id}.ytd`) ?? new Uint8Array(), png: t.edited ? files.get(`${p.id}/${t.id}.png`) : undefined })),
      }))
      clothStore.set({ version: 1, collection: meta.collection, pieces } satisfies ClothProject)
      setSelId(pieces[0]?.id ?? null)
      setMsg(`Projeto aberto: ${pieces.length} peças.`)
    } catch { setMsg(tr('Arquivo inválido. Use o _projeto.zip salvo pelo Cloth Studio.')) }
  }

  const fileInput = (label: string, accept: string, multiple: boolean, on: (f: FileList | null) => void, cls = btn()) => (
    <label className={`${cls} inline-flex cursor-pointer items-center justify-center`}>
      {label}
      <input type="file" accept={accept} multiple={multiple} className="hidden" onChange={(e) => { on(e.target.files); e.target.value = '' }} />
    </label>
  )
  const activeTex = texInfo[diffuseIndex(texInfo)]

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-sand/10 px-3">
        <span className="whitespace-nowrap text-[13px] font-semibold text-sand">{tr('Cloth Studio')}</span>
        <span className="ml-auto flex items-center gap-1.5">
          <TokenCoin />
          {fileInput('Abrir projeto', '.zip', false, (f) => { const x = f?.[0]; if (x) void openProject(x) }, `${btn('ghost')}`)}
          <button type="button" className={`${btn('ghost')}`} onClick={() => void saveProject()} disabled={!project.pieces.length}>{tr('Salvar projeto')}</button>
        </span>
      </header>
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}

      <div className="flex min-h-0 flex-1">
        <aside onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void addFiles(e.dataTransfer.files) }}
          className="flex w-[clamp(316px,23vw,440px)] shrink-0 flex-col border-r border-sand/10 bg-ink-900">
          <StepHeader n={1} right={<span className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/35">{tr('Galeria')}</span>}>{tr('Escolher peça')}</StepHeader>
          <div className="flex h-8 shrink-0 border-b border-sand/10" role="tablist">
            {([['project', 'Projeto'], ['library', 'Biblioteca GTA V']] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={left === k} onClick={() => setLeft(k)} className={`shrink-0 whitespace-nowrap px-3 text-xs transition-colors ${left === k ? 'text-sand shadow-[inset_0_-1px_0_#FFFFFF]' : 'text-sand/55 hover:text-sand'}`}>{l}</button>
            ))}
          </div>
          {left === 'library' ? (
            <Gallery activeKeys={new Set(library.map((l) => l.item.ydd.path))} onPick={(i, ctrl) => void pickLibrary(i, ctrl)}
              footer={(
                <div className="flex flex-col gap-1.5 border-t border-sand/10 p-2">
                  <p className="flex h-6 items-center gap-1 text-[11px] text-sand/35"><kbd className="inline-flex h-4 items-center vl-cut-sm border border-sand/20 px-1 font-mono text-[10px] text-sand/75">{tr('Ctrl')}</kbd>{tr('+ clique para combinar peças no personagem')}</p>
                  <button type="button" disabled={!library.length} onClick={() => void addLibraryToPack()} className={`${btn('accent')} w-full`}>{tr('Adicionar ao pack')}</button>
                </div>
              )} />
          ) : (
            <>
              <ul className="min-h-0 flex-1 overflow-y-auto py-1">
                {project.pieces.length === 0 ? (
                  <li className="mx-3 mt-2 border border-dashed border-sand/20 px-3 py-6 text-center text-xs leading-relaxed text-sand/55">
                    {tr('Arraste o .ydd e as .ytd para cá, use o botão abaixo ou pegue uma peça na Biblioteca GTA V.')}</li>
                ) : null}
                {project.pieces.map((p) => {
                  const on = p.id === selId && !library.length
                  const combined = combo.includes(p.id) && !library.length
                  return (
                    <li key={p.id}>
                      <button type="button" onClick={(e) => pickPiece(p, e.ctrlKey || e.metaKey)}
                        className={`flex h-9 w-full min-w-0 items-center gap-2 border-l-2 px-3 text-left text-xs ${on ? 'border-wine bg-wine/[0.18] text-sand' : combined ? 'border-sand/40 bg-sand/5 text-sand' : 'border-transparent text-sand/75 hover:bg-sand/5 hover:text-sand'}`}>
                        <span className="min-w-0 flex-1 truncate">{SLOT_LABEL[p.slot]} #{pad3(numbers.get(p.id) ?? 0)}</span>
                        <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-sand/35">{p.gender === 'mp_m_freemode_01' ? tr('Masculino') : tr('Feminino')}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <div className="flex flex-col gap-1.5 border-t border-sand/10 p-2">
                <p className="text-[10px] text-sand/35">{tr('Ctrl + clique para combinar peças no personagem.')}</p>
                {fileInput(tr('+ Adicionar Peça (.ydd + .ytd)'), '.ydd,.ytd', true, (f) => void addFiles(f), `${btn()} w-full`)}
              </div>
            </>
          )}
        </aside>

        <CharacterPreview gender={gender} worn={worn} setMsg={setMsg} onFace={setFace}
          onPieceRoot={(r) => { pieceRoot.current = r; setRootVersion((v) => v + 1) }}
          toolbarExtra={<button type="button" aria-pressed={uvOpen} onClick={() => setUvOpen((u) => !u)} className={`${btn(uvOpen ? 'active' : 'secondary')}`}>{tr('Editar UV')}</button>}
          overlay={uvOpen ? (
            <div className="absolute inset-y-0 left-0 flex w-1/2 flex-col border-r border-sand/10 bg-ink-900">
              <p className="flex h-7 shrink-0 items-center px-2 font-mono text-[10px] text-sand/55">{tr('UV map')}{' '}{face !== null ? `· face ${face}` : tr('· clique numa face no 3D')}</p>
              <div className="grid min-h-0 flex-1 place-items-center p-2"><canvas ref={uvCanvas} width={1024} height={1024} className="aspect-square max-h-full max-w-full vl-cut-sm border border-sand/20 bg-ink-800" aria-label={tr('Mapa UV')} /></div>
            </div>
          ) : watching ? <span className="absolute right-3 top-10 flex items-center gap-1.5 border border-wine bg-ink-900 px-2 py-1 text-[11px] text-sand"><span aria-hidden="true" className="size-1.5 bg-wine" />{tr('live-sync com o editor')}</span> : null} />

        <aside className="flex w-[clamp(260px,19vw,340px)] shrink-0 flex-col border-l border-sand/10 bg-ink-900 text-xs max-[1240px]:w-[260px]">
          <StepHeader n={3}>{tr('Peça · Variações · Exportar')}</StepHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
            <p className={head}>{tr('Projeto (')}<span className="tabular-nums">{project.pieces.length}</span>)</p>
            {sel ? (
              <>
                <input value={sel.name} onChange={(e) => setPiece(sel.id, (p) => ({ ...p, name: e.target.value }))} aria-label={tr('Nome da peça')}
                  className="h-7 vl-cut-sm border border-sand/20 bg-ink-800 px-2 text-sm text-sand outline-none focus:border-sand" />
                <p className="truncate text-sand/55">{SLOT_LABEL[sel.slot]} #{pad3(numbers.get(sel.id) ?? 0)} · {sel.gender === 'mp_m_freemode_01' ? tr('Masculino') : tr('Feminino')}</p>
                <div className="flex gap-1">
                  <button type="button" className={`${btn()} flex-1`} onClick={duplicate}>{tr('Duplicar')}{' '}<kbd className="inline-flex h-4 items-center vl-cut-sm border border-sand/20 px-1 font-mono text-[10px] text-sand/55">{tr('Ctrl J')}</kbd></button>
                  <button type="button" className={`${btn('ghost')}`} onClick={() => { update((p) => ({ ...p, pieces: p.pieces.filter((x) => x.id !== sel.id) })); setSelId(null) }}>{tr('Remover')}</button>
                </div>

                <p className={`${head} mt-2 flex justify-between`}><span>{tr('Variações (.ytd)')}</span><span className="tabular-nums">{sel.textures.length}</span></p>
                <div className="flex flex-wrap gap-1">
                  {sel.textures.map((t, i) => (
                    <button key={t.id} type="button" title={t.name} onClick={() => setTexIndex(i)}
                      className={`relative h-7 w-7 shrink-0 vl-cut-sm border font-mono text-xs uppercase transition-colors ${i === texIndex ? 'border-wine bg-wine text-sand' : 'border-sand/20 text-sand/75 hover:border-sand/[0.38] hover:text-sand'}`}>
                      {letter(i).toUpperCase()}{t.png ? <span aria-hidden="true" title="editada" className="absolute right-0.5 top-0.5 size-1 bg-sand" /> : null}
                    </button>
                  ))}
                  <label className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center vl-cut-sm border border-dashed border-sand/20 text-sand/55 hover:border-sand/[0.38] hover:text-sand" title={tr('Nova variação (.ytd)')}>
                    +<input type="file" accept=".ytd" multiple className="hidden" onChange={(e) => { void addVariation(e.target.files); e.target.value = '' }} />
                  </label>
                </div>
                <div className="flex gap-1">
                  <button type="button" className={btn()} disabled={texIndex === 0} onClick={() => moveVariation(-1)} title={tr('Mover para a esquerda (a ordem vira a, b, c)')} aria-label={tr('Mover variação para a esquerda')}>‹</button>
                  <button type="button" className={btn()} disabled={!sel.textures[texIndex + 1]} onClick={() => moveVariation(1)} title={tr('Mover para a direita')} aria-label={tr('Mover variação para a direita')}>›</button>
                  <button type="button" className={`${btn()} flex-1`} disabled={!tex} onClick={duplicateVariation}>{tr('Duplicar')}</button>
                  <button type="button" className={`${btn()} flex-1`} disabled={!tex} onClick={() => { setPiece(sel.id, (p) => ({ ...p, textures: p.textures.filter((_, i) => i !== texIndex) })); setTexIndex((k) => Math.max(0, k - 1)) }}>{tr('Excluir')}</button>
                </div>
                {tex ? (
                  <div className="flex min-w-0 items-center gap-2 vl-cut-sm border border-sand/10 bg-ink-800 p-2">
                    <span aria-hidden="true" className="h-7 w-7 shrink-0 border border-sand/10 bg-vp" />
                    <div className="flex min-w-0 flex-col">
                      <span className="text-[10px] text-sand/55">{tr('Textura ativa ·')}{' '}{letter(texIndex).toUpperCase()}</span>
                      <span className="truncate font-mono text-[11px] tabular-nums text-sand" title={`${tex.name}${activeTex ? ` · ${activeTex.width}×${activeTex.height} · ${activeTex.format}` : ''}`}>
                        {tex.name.replace(/\.ytd$/i, '')}{activeTex ? ` · ${activeTex.width}×${activeTex.height}` : ''}
                      </span>
                    </div>
                  </div>
                ) : <p className="text-sand/35">{tr('Sem textura vinculada.')}</p>}
                <div className="grid grid-cols-2 gap-1">
                  {fileInput('Vincular arquivo', '.ytd', false, (f) => void linkFile(f), `${btn()} w-full`)}
                  <button type="button" className={`${btn()} w-full`} disabled={!tex?.png} onClick={() => setPiece(sel.id, (p) => ({ ...p, textures: p.textures.map((t, i) => (i === texIndex ? { ...t, png: undefined } : t)) }))} title={tr('Volta para o .ytd original')}>{tr('Desvincular arquivo')}</button>
                </div>
                <button type="button" className={`${btn('accent')} w-full`} disabled={!tex} onClick={() => { if (!pro) { window.dispatchEvent(new CustomEvent('vellum:upgrade', { detail: 'recurso_pro' })); return } void editTexture() }}>{tr('Editar PSD (live-sync Ctrl+S)')}{pro ? null : <span className="font-mono text-[10px] opacity-75">{tr('· PRO')}</span>}</button>

                <p className={`${head} mt-2`}>{tr('Exportar')}</p>
                <div className="flex flex-col gap-1">
                  <button type="button" className={`${btn()} w-full`} disabled={!tex} onClick={() => void exportTexture()}>{tr('Textura')}<CostTag action="texture" /></button>
                  <button type="button" className={`${btn()} w-full`} onClick={() => void exportUv()}>{tr('UV map')}<CostTag action="texture" /></button>
                  <button type="button" className={`${btn()} w-full`} onClick={() => void exportObj()}>{tr('OBJ')}<CostTag action="cloth" /></button>
                </div>
              </>
            ) : <p className="text-sand/35">{tr('Escolha uma peça do projeto.')}</p>}
          </div>
          <div className="flex flex-col gap-2 border-t border-sand/10 p-3">
            <label className="flex flex-col gap-1 text-sand/55">
              {tr('Nome do Pack (Prefixo)')}<input value={project.collection} onChange={(e) => update((p) => ({ ...p, collection: e.target.value }))} aria-invalid={!collectionOk}
                className={`h-7 vl-cut-sm border bg-ink-800 px-2 font-mono text-xs text-sand outline-none ${collectionOk ? 'border-sand/20 focus:border-sand' : 'border-wine-hover shadow-[inset_2px_0_0_#FFFFFF]'}`} />
              <span className={`text-[10px] ${collectionOk ? 'text-sand/35' : 'text-sand'}`}>{tr('só letras minúsculas e números, começando por letra')}</span>
            </label>
            <ShieldToggle />
            <button type="button" onClick={() => void exportAddon()} disabled={!project.pieces.length} className={`${btn('primary', 'lg')} w-full`}>
              {tr('Exportar addon ZIP')}<CostTag action="cloth" />
            </button>
            <p className="text-center font-mono text-[10px] text-sand/35">{tr('fxmanifest · .meta · .ymt · stream/')}</p>
          </div>
        </aside>
      </div>
    </div>
  )
}
