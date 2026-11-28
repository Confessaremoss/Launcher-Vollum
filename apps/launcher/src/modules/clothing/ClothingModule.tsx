// VELLUM Cloth Studio em 3 colunas: 1) peças e slots, 2) prévia 3D (no personagem ou isolada),
// 3) texturas e exportar. Padrão de add-on do grzyClothTool.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { api } from '../../api'
import { errorMessage } from '../../messages'
import { MiniViewer } from '../../core/viewport/MiniViewer'
import { drawUv, uvPng, uvTriangles } from '../../core/export/meshExport'
import { unzip, zip, type ZipEntry } from '../../animator/export/zip'
import { GENDERS, SLOT_LABEL, letter, pad3, parseClothName, validCollection, type Gender, type Slot } from './names'
import { clothStore, drawableNumbers, duplicatePiece, newId, type ClothPiece, type ClothProject } from './store'
import { buildClothResource } from './resource'
import { SLOT_ANCHOR, coveredBody, loadBody } from './body'
import { diffusePng } from './texture'

// Rótulos diretos, na ordem que mais se usa.
const CATEGORIES: Array<[Slot, string]> = [
  ['jbib', 'Jaquetas'], ['accs', 'Camisetas'], ['task', 'Coletes'], ['lowr', 'Calças'], ['feet', 'Calçados'],
  ['berd', 'Máscaras'], ['hair', 'Cabelos'], ['head', 'Cabeças'], ['hand', 'Mãos e bolsas'], ['teef', 'Acessórios de pescoço'],
  ['decl', 'Decalques'], ['uppr', 'Braços'],
  ['p_head', 'Chapéus'], ['p_eyes', 'Óculos'], ['p_ears', 'Brincos'], ['p_lwrist', 'Relógios'], ['p_rwrist', 'Pulseiras'],
]
const btn = 'h-7 shrink-0 whitespace-nowrap border border-sand/20 px-2.5 text-xs text-sand hover:border-wine disabled:opacity-30'

export function ClothingModule() {
  const project = useSyncExternalStore(clothStore.subscribe, clothStore.get)
  const update = clothStore.update
  const [gender, setGender] = useState<Gender>('mp_m_freemode_01')
  const [slot, setSlot] = useState<Slot>('jbib')
  const [selId, setSelId] = useState<string | null>(null)
  const [texIndex, setTexIndex] = useState(0)
  const [msg, setMsg] = useState<string | null>(null)
  const numbers = useMemo(() => drawableNumbers(project.pieces), [project.pieces])
  const inGender = project.pieces.filter((p) => p.gender === gender)
  // Só aparecem as categorias que têm peça importada (na ordem da lista fixa; slots fora dela no fim).
  const used: Array<[Slot, string]> = [
    ...CATEGORIES.filter(([c]) => inGender.some((p) => p.slot === c)),
    ...[...new Set(inGender.map((p) => p.slot))].filter((c) => !CATEGORIES.some(([k]) => k === c)).map((c): [Slot, string] => [c, SLOT_LABEL[c]]),
  ]
  const inSlot = inGender.filter((p) => p.slot === slot)
  const sel = project.pieces.find((p) => p.id === selId) ?? null
  const collectionOk = validCollection(project.collection)
  const setPiece = (id: string, fn: (p: ClothPiece) => ClothPiece) => update((p) => ({ ...p, pieces: p.pieces.map((x) => (x.id === id ? fn(x) : x)) }))

  const duplicate = () => {
    if (!sel) return
    const copy = duplicatePiece(sel)
    update((p) => { const i = p.pieces.findIndex((x) => x.id === sel.id); const list = [...p.pieces]; list.splice(i + 1, 0, copy); return { ...p, pieces: list } })
    setSelId(copy.id)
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
    if (!ydds.length) return setMsg('Escolha o .ydd da peça (pode marcar as .ytd junto).')
    const added: ClothPiece[] = []
    for (const f of ydds) {
      const parsed = parseClothName(f.name)
      const mine = ytds.filter((t) => { const q = parseClothName(t.name); return parsed && q ? q.slot === parsed.slot && q.drawable === parsed.drawable : ydds.length === 1 })
      added.push({
        id: newId(), name: f.name.replace(/\.ydd$/i, ''), gender: parsed?.gender ?? gender, slot: parsed?.slot ?? slot,
        ydd: { name: f.name, data: new Uint8Array(await f.arrayBuffer()) },
        textures: await Promise.all(mine.map(async (t) => ({ id: newId(), name: t.name, data: new Uint8Array(await t.arrayBuffer()) }))),
        flags: 0,
      })
    }
    update((p) => ({ ...p, pieces: [...p.pieces, ...added] }))
    const first = added[0]
    if (first) { setGender(first.gender); setSlot(first.slot); setSelId(first.id); setTexIndex(0) }
  }

  const textureBytes = async (p: ClothPiece, i: number): Promise<Uint8Array> => {
    const t = p.textures[i]
    if (!t) return new Uint8Array()
    if (!t.png) return t.data
    const info = await api.explorer.ytdInfo(t.data).catch(() => [])
    return api.buildYtd([{ name: info[0]?.name ?? t.name.replace(/\.ytd$/i, ''), png: t.png }])
  }

  const exportResource = async () => {
    if (!collectionOk) return setMsg('Nome do pack inválido: só letras minúsculas e números, começando por letra.')
    if (!project.pieces.length) return setMsg('Adicione pelo menos uma peça.')
    try {
      const ready = new Map<string, Uint8Array>()
      for (const p of project.pieces) for (let i = 0; i < p.textures.length; i++) ready.set(`${p.id}:${i}`, await textureBytes(p, i))
      const files = buildClothResource(project.pieces, project.collection, (p, i) => ready.get(`${p.id}:${i}`) ?? new Uint8Array())
      setMsg(`Add-on salvo em ${await api.saveExport(`${project.collection}.zip`, zip(files))}. Falta o .ymt: veja o LEIA-ME.`)
    } catch (e) { setMsg(errorMessage(e)) }
  }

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
    try { setMsg(`Projeto salvo em ${await api.saveExport(`${project.collection}_projeto.zip`, zip(files))}`) } catch (e) { setMsg(errorMessage(e)) }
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
    } catch { setMsg('Arquivo inválido. Use o _projeto.zip salvo pelo Cloth Studio.') }
  }

  const addTextures = async (files: FileList | null) => {
    if (!sel) return
    const add = await Promise.all(Array.from(files ?? []).filter((f) => /\.ytd$/i.test(f.name)).map(async (f) => ({ id: newId(), name: f.name, data: new Uint8Array(await f.arrayBuffer()) })))
    setPiece(sel.id, (p) => ({ ...p, textures: [...p.textures, ...add] }))
  }

  const moveTexture = (i: number, dir: -1 | 1) => {
    if (!sel) return
    const j = i + dir
    setPiece(sel.id, (p) => {
      const list = [...p.textures]
      const a = list[i]
      const b = list[j]
      if (!a || !b) return p
      list[i] = b
      list[j] = a
      return { ...p, textures: list }
    })
    if (texIndex === i) setTexIndex(j)
    else if (texIndex === j) setTexIndex(i)
  }

  const editRef = useRef<(() => void) | null>(null)

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-sand/10 px-3">
        <span className="text-[13px] font-semibold text-sand">Cloth Studio</span>
        <span className="ml-auto flex gap-1.5">
          <label className={`${btn} inline-flex cursor-pointer items-center border-transparent text-sand/60`}>Abrir projeto<input type="file" accept=".zip" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void openProject(f); e.target.value = '' }} /></label>
          <button type="button" className={`${btn} border-transparent text-sand/60`} onClick={() => void saveProject()} disabled={!project.pieces.length}>Salvar projeto</button>
        </span>
      </header>
      {msg ? <p role="status" className="flex border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75">{msg}<button type="button" className="ml-auto text-sand/40 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}

      <div className="flex min-h-0 flex-1">
        {/* 1. Peças e slots */}
        <aside onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void addFiles(e.dataTransfer.files) }}
          className="flex w-[clamp(13rem,20vw,16rem)] shrink-0 flex-col border-r border-sand/10 bg-[#070707]">
          <h2 className="px-3 pt-3 font-mono text-[10.5px] uppercase tracking-[0.18em] text-sand/45">1. Peças e slots</h2>
          <div className="m-3 mb-2 grid grid-cols-2 border border-sand/15" role="group" aria-label="Personagem">
            {GENDERS.map(([g, l]) => (
              <button key={g} type="button" aria-pressed={gender === g} onClick={() => { setGender(g); setSelId(null) }} className={`h-8 text-xs ${gender === g ? 'bg-wine text-sand' : 'text-sand/55 hover:text-sand'}`}>{l}</button>
            ))}
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {used.length === 0 ? (
              <li className="mx-3 mt-2 border border-dashed border-sand/20 px-3 py-6 text-center text-xs leading-relaxed text-sand/45">
                Arraste o .ydd e as .ytd da roupa para cá, ou use o botão abaixo. A categoria aparece sozinha.
              </li>
            ) : null}
            {used.map(([s, label]) => {
              const count = inGender.filter((p) => p.slot === s).length
              const open = slot === s
              return (
                <li key={s}>
                  <button type="button" onClick={() => { setSlot(s); const first = inGender.find((p) => p.slot === s); if (first) { setSelId(first.id); setTexIndex(0) } }} aria-expanded={open}
                    className={`flex h-8 w-full items-center gap-2 border-l-2 px-3 text-left text-xs ${open ? 'border-wine bg-wine/15 text-sand' : 'border-transparent text-sand/65 hover:bg-sand/5 hover:text-sand'}`}>
                    <span className="min-w-0 truncate">{label}</span> <span className="shrink-0 font-mono text-[10.5px] text-sand/35">[{s}]</span>
                    <span className="ml-auto shrink-0 font-mono text-[10.5px] text-sand/40">{count || ''}</span>
                  </button>
                  {open ? (
                    <ul className="border-b border-sand/10 pb-1">
                      {inSlot.map((p) => (
                        <li key={p.id}>
                          <button type="button" onClick={() => { setSelId(p.id); setTexIndex(0) }}
                            className={`flex h-7 w-full items-center gap-2 pl-7 pr-3 text-left font-mono text-[11px] ${p.id === selId ? 'bg-sand/10 text-sand' : 'text-sand/55 hover:text-sand'}`}>
                            <span>{pad3(numbers.get(p.id) ?? 0)}</span>
                            <span className="truncate font-sans text-sand/45">{p.name}</span>
                          </button>
                        </li>
                      ))}
                      {inSlot.length === 0 ? <li className="py-1.5 pl-7 text-[11px] text-sand/30">Nenhuma peça aqui.</li> : null}
                    </ul>
                  ) : null}
                </li>
              )
            })}
          </ul>
          <label className={`${btn} m-3 inline-flex h-9 cursor-pointer items-center justify-center border-sand/30`}>
            + Adicionar Peça (.ydd)
            <input type="file" accept=".ydd,.ytd" multiple className="hidden" onChange={(e) => { void addFiles(e.target.files); e.target.value = '' }} />
          </label>
        </aside>

        {/* 2. Preview 3D */}
        <Preview piece={sel} texIndex={texIndex} setMsg={setMsg} editRef={editRef}
          onTexturePng={(png) => sel && setPiece(sel.id, (p) => ({ ...p, textures: p.textures.map((t, i) => (i === texIndex ? { ...t, png } : t)) }))} />

        {/* 3. Texturas e exportar */}
        <aside className="flex w-[clamp(14rem,22vw,18rem)] shrink-0 flex-col border-l border-sand/10 bg-[#070707] text-xs">
          <h2 className="px-3 pt-3 font-mono text-[10.5px] uppercase tracking-[0.18em] text-sand/45">3. Texturas e exportar</h2>
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
            {sel ? (
              <>
                <input value={sel.name} onChange={(e) => setPiece(sel.id, (p) => ({ ...p, name: e.target.value }))} aria-label="Nome da peça"
                  className="h-8 border border-sand/15 bg-black px-2 text-sm text-sand outline-none focus:border-wine" />
                <p className="font-mono text-[11px] text-sand/45">{SLOT_LABEL[sel.slot]} · {sel.slot}_{pad3(numbers.get(sel.id) ?? 0)}</p>
                <p className="mt-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-sand/45">Texturas ({sel.textures.length})</p>
                <p className="-mt-1 text-[10.5px] text-sand/35">A ordem vira a, b, c no pack.</p>
                <ul className="flex flex-col border border-sand/10">
                  {sel.textures.map((t, i) => (
                    <li key={t.id} className={`flex h-8 min-w-0 items-center justify-between gap-2 border-b border-sand/5 pl-2 pr-1 last:border-0 ${i === texIndex ? 'bg-wine/20' : 'hover:bg-sand/5'}`}>
                      <button type="button" onClick={() => setTexIndex(i)} title={t.name} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sand">
                        <span className="shrink-0 whitespace-nowrap font-mono">{String(i).padStart(2, '0')} - _{letter(i)}_</span>
                        <span className="min-w-0 flex-1 truncate text-[10.5px] text-sand/35">{t.name}</span>
                        {t.png ? <span className="shrink-0 whitespace-nowrap text-[10px] text-champagne">editada</span> : null}
                      </button>
                      <span className="flex shrink-0 items-center gap-1">
                        <button type="button" aria-label="Subir" disabled={i === 0} onClick={() => moveTexture(i, -1)} className="h-6 w-5 text-sand/45 hover:text-sand disabled:opacity-20">↑</button>
                        <button type="button" aria-label="Descer" disabled={i === sel.textures.length - 1} onClick={() => moveTexture(i, 1)} className="h-6 w-5 text-sand/45 hover:text-sand disabled:opacity-20">↓</button>
                        <button type="button" aria-label="Excluir textura" onClick={() => { setPiece(sel.id, (p) => ({ ...p, textures: p.textures.filter((x) => x.id !== t.id) })); setTexIndex((k) => Math.max(0, k >= i ? k - 1 : k)) }} className="h-6 w-5 text-sand/35 hover:text-sand">×</button>
                      </span>
                    </li>
                  ))}
                  {sel.textures.length === 0 ? <li className="px-2 py-2 text-sand/35">Sem textura ainda.</li> : null}
                </ul>
                <label className={`${btn} inline-flex cursor-pointer items-center justify-center`}>
                  + Nova Textura (.ytd)
                  <input type="file" accept=".ytd" multiple className="hidden" onChange={(e) => { void addTextures(e.target.files); e.target.value = '' }} />
                </label>
                <button type="button" className={btn} disabled={!sel.textures.length} onClick={() => editRef.current?.()}>Editar UV / Photoshop</button>
                <button type="button" className={btn} onClick={duplicate}>Duplicar Peça <kbd className="font-mono text-sand/40">Ctrl+J</kbd></button>
                <button type="button" className={`${btn} border-transparent text-sand/45`} onClick={() => { update((p) => ({ ...p, pieces: p.pieces.filter((x) => x.id !== sel.id) })); setSelId(null) }}>Remover peça</button>
              </>
            ) : <p className="text-sand/35">Escolha uma peça na coluna 1.</p>}
          </div>
          <div className="flex flex-col gap-2 border-t border-sand/10 p-3">
            <label className="flex flex-col gap-1 text-sand/60">
              Nome do Pack (Prefixo)
              <input value={project.collection} onChange={(e) => update((p) => ({ ...p, collection: e.target.value }))} aria-invalid={!collectionOk}
                className={`h-8 border bg-black px-2 font-mono text-sm text-sand outline-none ${collectionOk ? 'border-sand/15 focus:border-wine' : 'border-wine text-champagne'}`} />
              <span className={`text-[10.5px] ${collectionOk ? 'text-sand/35' : 'text-champagne'}`}>só letras minúsculas e números, começando por letra</span>
            </label>
            <button type="button" onClick={() => void exportResource()} disabled={!project.pieces.length}
              className="h-10 border border-wine bg-wine text-sm font-medium text-sand hover:bg-[#99002a] disabled:opacity-30">
              Exportar Add-on FiveM
            </button>
            <p className="text-[10.5px] text-sand/35">{project.pieces.length} peças no pack · o .ymt ainda precisa ser gerado fora (veja o LEIA-ME)</p>
          </div>
        </aside>
      </div>
    </div>
  )
}

function Preview({ piece, texIndex, setMsg, onTexturePng, editRef }: {
  piece: ClothPiece | null
  texIndex: number
  setMsg: (s: string | null) => void
  onTexturePng: (png: Uint8Array) => void
  editRef: { current: (() => void) | null }
}) {
  const host = useRef<HTMLDivElement>(null)
  const uvCanvas = useRef<HTMLCanvasElement>(null)
  const viewer = useRef<MiniViewer | null>(null)
  const pieceRoot = useRef<import('three').Object3D | null>(null)
  const tris = useRef<Float32Array[]>([])
  const [onBody, setOnBody] = useState(true)
  const [noBody, setNoBody] = useState(false)
  const [spin, setSpin] = useState(false)
  const [light, setLight] = useState(1)
  const [showUv, setShowUv] = useState(false)
  const [face, setFace] = useState<number | null>(null)
  const [watching, setWatching] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!host.current) return
    const v = new MiniViewer(host.current)
    v.onFace = setFace
    viewer.current = v
    return () => v.dispose()
  }, [])
  useEffect(() => { if (viewer.current) viewer.current.autoRotate = spin }, [spin])
  useEffect(() => { viewer.current?.setBrightness(light) }, [light])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target
      if (el instanceof HTMLElement && el.matches('input,textarea,select')) return
      if (e.code === 'Space') { e.preventDefault(); setSpin((s) => !s) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const tex = piece?.textures[texIndex]
  useEffect(() => {
    let cancelled = false
    setLoaded(false)
    setFace(null)
    setWatching(null)
    viewer.current?.clear()
    pieceRoot.current = null
    if (!piece) return
    void (async () => {
      try {
        const glb = await api.ydrToGlb(piece.ydd.data, tex?.data)
        const buf = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer
        const png = tex ? tex.png ?? await diffusePng(tex.data) : null
        const body = onBody ? await loadBody(piece.gender).catch(() => null) : null
        const v = viewer.current
        if (cancelled || !v) return
        setNoBody(onBody && !body)
        let root: import('three').Object3D | undefined
        if (onBody) {
          // Corpo do jogo (ou manequim) + peça no lugar do slot. A parte do corpo coberta sai.
          const hide = coveredBody(piece.slot)
          const parts = (body ?? []).filter((b) => b.slot !== hide)
          const roots = await v.loadOnBody(parts.map((b) => b.glb), buf, SLOT_ANCHOR[piece.slot] ?? { y: 0.6, h: 0.3 })
          parts.forEach((b, i) => { const r = roots[i]; if (b.png && r) v.setTexture(b.png, r) })
          root = roots[roots.length - 1]
        } else {
          root = await v.loadGlb(buf)
        }
        pieceRoot.current = root ?? null
        tris.current = root ? uvTriangles(root) : []
        if (png && root) v.setTexture(png, root)
        setLoaded(true)
      } catch (e) { if (!cancelled) setMsg(errorMessage(e)) }
    })()
    return () => { cancelled = true }
  }, [piece?.id, piece?.ydd, piece?.gender, piece?.slot, tex?.id, tex?.data, onBody]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (showUv && uvCanvas.current) drawUv(uvCanvas.current, loaded ? tris.current : [], { size: 512, highlight: face === null ? undefined : new Set([face]) })
  }, [loaded, face, showUv])

  // Live-sync: o editor externo salvou (Ctrl+S) → a textura nova aparece no 3D.
  useEffect(() => {
    if (!watching) return
    let last = 0
    let stop = false
    const tick = async () => {
      try {
        const m = await api.explorer.modified(watching)
        if (last && m !== last) {
          const png = await api.explorer.readFile(watching)
          if (pieceRoot.current) viewer.current?.setTexture(png, pieceRoot.current)
          onTexturePng(png)
        }
        last = m
      } catch { /* arquivo sumiu: espera */ }
      if (!stop) setTimeout(() => void tick(), 1000)
    }
    void tick()
    return () => { stop = true }
  }, [watching]) // eslint-disable-line react-hooks/exhaustive-deps

  editRef.current = () => {
    if (!piece || !tex || !pieceRoot.current) return
    const root = pieceRoot.current
    void (async () => {
      try {
        const base = `${piece.slot}_${piece.id}_${texIndex + 1}`
        const png = tex.png ?? await diffusePng(tex.data)
        if (!png) throw new Error('textura')
        await api.explorer.openForEdit(`${base}_uv`, await uvPng(root, 2048))
        const path = await api.explorer.openForEdit(base, png)
        setWatching(path)
        setMsg(`Abrimos a textura e o ${base}_uv.png. Coloque o UV como camada por cima; cada Ctrl+S atualiza o 3D.`)
      } catch (e) { setMsg(errorMessage(e)) }
    })()
  }

  const capture = async (view: 'front' | 'back' | 'current') => {
    const v = viewer.current
    if (!v || !piece) return
    setSpin(false)
    if (view !== 'current') v.setView(view === 'front' ? 0 : 180)
    await new Promise((r) => requestAnimationFrame(r))
    try {
      const png = await v.capture()
      setMsg(`Print salvo em ${await api.saveExport(`${piece.slot}_${view}.zip`, zip([{ path: `${piece.name}_${view}.png`, data: png }]))}`)
    } catch (e) { setMsg(errorMessage(e)) }
  }

  const seg = (on: boolean) => `h-7 px-3 text-xs ${on ? 'bg-wine text-sand' : 'text-sand/55 hover:text-sand'}`
  return (
    <section className="flex min-w-0 flex-1 flex-col" aria-label="2. Preview 3D">
      <div className="flex h-10 shrink-0 items-center gap-2 overflow-x-auto whitespace-nowrap border-b border-sand/10 px-3 text-xs text-sand/60">
        <span className="hidden font-mono text-[10.5px] uppercase tracking-[0.18em] text-sand/45 xl:inline">2. Preview 3D</span>
        <div className="ml-2 flex border border-sand/15" role="group" aria-label="Modo">
          <button type="button" aria-pressed={onBody} onClick={() => setOnBody(true)} className={seg(onBody)}>No Personagem</button>
          <button type="button" aria-pressed={!onBody} onClick={() => setOnBody(false)} className={seg(!onBody)}>Isolado</button>
        </div>
        <button type="button" aria-pressed={spin} onClick={() => setSpin((s) => !s)} className={`${btn} ${spin ? 'border-wine bg-wine/40' : ''}`}>Girar <kbd className="font-mono text-sand/40">Espaço</kbd></button>
        <label className="flex items-center gap-1.5">Luz
          <input type="range" min={0.3} max={2.5} step={0.05} value={light} onChange={(e) => setLight(Number(e.target.value))} aria-label="Brilho do estúdio" className="w-28 accent-wine" />
        </label>
        <span className="ml-auto flex items-center gap-1">
          <button type="button" aria-pressed={showUv} onClick={() => setShowUv((s) => !s)} className={btn}>UV</button>
          <span className="ml-2 hidden lg:inline">Tirar Print PNG</span>
          {(['front', 'back', 'current'] as const).map((v) => (
            <button key={v} type="button" disabled={!loaded} onClick={() => void capture(v)} className={btn}>{v === 'front' ? 'Frente' : v === 'back' ? 'Costas' : 'Atual'}</button>
          ))}
        </span>
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div ref={host} className="relative min-w-0 flex-1 bg-[#0b0b0b]" />
        {!piece ? <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-sand/35">Escolha ou adicione uma peça na coluna 1.</p> : null}
        {noBody && onBody && piece ? (
          <p className="absolute left-3 top-3 max-w-sm border border-sand/15 bg-black/85 px-3 py-2 text-[11px] text-sand/70">
            Manequim provisório. Para usar o corpo original do GTA, monte o catálogo no VELLUM Explorer (uma vez).
          </p>
        ) : null}
        {watching ? <span className="absolute right-3 top-3 flex items-center gap-1.5 border border-wine bg-black/85 px-2 py-1 text-[11px] text-sand"><span aria-hidden="true" className="size-1.5 bg-wine" />live-sync com o editor</span> : null}
        {showUv ? (
          <div className="flex w-[17rem] shrink-0 flex-col border-l border-sand/10 bg-[#070707]">
            <p className="flex h-7 items-center px-2 font-mono text-[10.5px] text-sand/45">UV {face !== null ? `· face ${face}` : '· clique numa face no 3D'}</p>
            <canvas ref={uvCanvas} width={512} height={512} className="aspect-square w-full border-y border-sand/10 bg-black" aria-label="Mapa UV" />
          </div>
        ) : null}
      </div>
      <p className="border-t border-sand/10 px-3 py-1 text-[10.5px] text-sand/35">Arrastar gira · scroll zoom · botão do meio move · Shift + meio sobe/desce</p>
    </section>
  )
}
