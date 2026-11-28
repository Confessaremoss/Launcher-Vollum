// VELLUM Cloth Studio: coleção de roupas add-on (padrão grzyClothTool) com prévia 3D,
// inspetor UV, edição de textura no editor externo com live-sync e export da resource.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { api } from '../../api'
import { errorMessage } from '../../messages'
import { MiniViewer } from '../../core/viewport/MiniViewer'
import { drawUv, uvPng, uvTriangles } from '../../core/export/meshExport'
import { unzip, zip, type ZipEntry } from '../../animator/export/zip'
import { COMPONENTS, GENDERS, PROPS, SLOT_LABEL, letter, pad3, parseClothName, validCollection, type Gender, type Slot } from './names'
import { clothStore, drawableNumbers, duplicatePiece, newId, type ClothPiece, type ClothProject } from './store'
import { buildClothResource } from './resource'

const SLOTS: Slot[] = [...COMPONENTS, ...PROPS]
const input = 'h-7 border border-sand/15 bg-black px-2 text-xs text-sand outline-none focus:border-wine'
const btn = 'h-7 border border-sand/20 px-2.5 text-xs text-sand hover:border-wine disabled:opacity-30'

export function ClothingModule() {
  const project = useSyncExternalStore(clothStore.subscribe, clothStore.get)
  const update = clothStore.update
  const [selId, setSelId] = useState<string | null>(null)
  const [texIndex, setTexIndex] = useState(0)
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())
  const [genderFilter, setGenderFilter] = useState<Gender | 'all'>('all')
  const [addGender, setAddGender] = useState<Gender>('mp_m_freemode_01')
  const [addSlot, setAddSlot] = useState<Slot>('jbib')
  const [msg, setMsg] = useState<string | null>(null)
  const numbers = useMemo(() => drawableNumbers(project.pieces), [project.pieces])
  const visible = project.pieces.filter((p) => genderFilter === 'all' || p.gender === genderFilter)
  const sel = project.pieces.find((p) => p.id === selId) ?? null
  const collectionOk = validCollection(project.collection)

  const setPiece = (id: string, fn: (p: ClothPiece) => ClothPiece) => update((p) => ({ ...p, pieces: p.pieces.map((x) => (x.id === id ? fn(x) : x)) }))

  // Ctrl+J duplica, Delete remove.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target
      if (el instanceof HTMLElement && el.matches('input,textarea,select')) return
      if (!sel) return
      if (e.ctrlKey && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        const copy = duplicatePiece(sel)
        update((p) => { const i = p.pieces.findIndex((x) => x.id === sel.id); const list = [...p.pieces]; list.splice(i + 1, 0, copy); return { ...p, pieces: list } })
        setSelId(copy.id)
      } else if (e.key === 'Delete') {
        update((p) => ({ ...p, pieces: p.pieces.filter((x) => x.id !== sel.id) }))
        setSelId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sel, update])

  const addFiles = async (files: FileList | null) => {
    if (!files) return
    const list = Array.from(files)
    const ydds = list.filter((f) => /\.ydd$/i.test(f.name))
    const ytds = list.filter((f) => /\.ytd$/i.test(f.name))
    if (!ydds.length) return setMsg('Escolha pelo menos um .ydd (e as .ytd dele).')
    const added: ClothPiece[] = []
    for (const f of ydds) {
      const parsed = parseClothName(f.name)
      const mine = ytds.filter((t) => { const q = parseClothName(t.name); return parsed && q ? q.slot === parsed.slot && q.drawable === parsed.drawable : ydds.length === 1 })
      added.push({
        id: newId(),
        name: f.name.replace(/\.ydd$/i, ''),
        gender: parsed?.gender ?? addGender,
        slot: parsed?.slot ?? addSlot,
        ydd: { name: f.name, data: new Uint8Array(await f.arrayBuffer()) },
        textures: await Promise.all(mine.map(async (t) => ({ id: newId(), name: t.name, data: new Uint8Array(await t.arrayBuffer()) }))),
        flags: 0,
      })
    }
    update((p) => ({ ...p, pieces: [...p.pieces, ...added] }))
    setSelId(added[0]?.id ?? null)
    setMsg(`${added.length} peça(s) adicionada(s).`)
  }

  const textureBytes = async (p: ClothPiece, i: number): Promise<Uint8Array> => {
    const t = p.textures[i]
    if (!t) return new Uint8Array()
    if (!t.png) return t.data
    const info = await api.explorer.ytdInfo(t.data).catch(() => [])
    return api.buildYtd([{ name: info[0]?.name ?? t.name.replace(/\.ytd$/i, ''), png: t.png }])
  }

  const exportResource = async () => {
    if (!collectionOk) return setMsg('Prefixo da coleção inválido: só letras minúsculas e números, começando por letra.')
    const pieces = project.pieces.filter((p) => checked.size === 0 || checked.has(p.id))
    if (!pieces.length) return setMsg('Nenhuma peça para exportar.')
    try {
      const ready = new Map<string, Uint8Array>()
      for (const p of pieces) for (let i = 0; i < p.textures.length; i++) ready.set(`${p.id}:${i}`, await textureBytes(p, i))
      const files = buildClothResource(pieces, project.collection, (p, i) => ready.get(`${p.id}:${i}`) ?? new Uint8Array())
      setMsg(`Resource salva em ${await api.saveExport(`${project.collection}.zip`, zip(files))}. Falta o .ymt: veja o LEIA-ME.`)
    } catch (e) { setMsg(errorMessage(e)) }
  }

  const saveProject = async () => {
    const meta = {
      version: 1, collection: project.collection,
      pieces: project.pieces.map((p) => ({ ...p, ydd: { name: p.ydd.name }, textures: p.textures.map((t) => ({ id: t.id, name: t.name, edited: !!t.png })) })),
    }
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
    } catch { setMsg('Arquivo de projeto inválido (use o _projeto.zip salvo pelo Cloth Studio).') }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-sand/10 px-3">
        <span className="text-[13px] font-semibold text-sand">Cloth Studio</span>
        <label className="ml-3 flex items-center gap-1.5 text-[11px] text-sand/55">
          Coleção
          <input value={project.collection} onChange={(e) => update((p) => ({ ...p, collection: e.target.value }))} aria-invalid={!collectionOk}
            className={`${input} w-36 font-mono ${collectionOk ? '' : 'border-wine text-champagne'}`} />
        </label>
        {!collectionOk ? <span className="text-[11px] text-champagne">só a-z e 0-9, começando por letra</span> : null}
        <span className="ml-auto flex gap-1.5">
          <label className={`${btn} inline-flex cursor-pointer items-center`}>Abrir projeto<input type="file" accept=".zip" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void openProject(f); e.target.value = '' }} /></label>
          <button type="button" className={btn} onClick={() => void saveProject()} disabled={!project.pieces.length}>Salvar projeto</button>
          <button type="button" className={`${btn} border-wine bg-wine hover:bg-[#99002a]`} onClick={() => void exportResource()} disabled={!project.pieces.length}>
            Exportar add-on{checked.size ? ` (${checked.size})` : ''}
          </button>
        </span>
      </header>
      {msg ? <p role="status" className="flex border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75">{msg}<button type="button" className="ml-auto text-sand/40 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-72 shrink-0 flex-col border-r border-sand/10 bg-[#070707]">
          <div className="flex flex-col gap-1.5 border-b border-sand/10 p-2">
            <div className="flex gap-1">
              <select value={addGender} onChange={(e) => setAddGender(e.target.value as Gender)} aria-label="Gênero da peça nova" className={`${input} flex-1`}>
                {GENDERS.map(([g, l]) => <option key={g} value={g}>{l}</option>)}
              </select>
              <select value={addSlot} onChange={(e) => setAddSlot(e.target.value as Slot)} aria-label="Slot da peça nova" className={`${input} flex-1`}>
                {SLOTS.map((s) => <option key={s} value={s}>{s} · {SLOT_LABEL[s]}</option>)}
              </select>
            </div>
            <label className={`${btn} inline-flex cursor-pointer items-center justify-center`}>
              Adicionar .ydd + .ytd
              <input type="file" accept=".ydd,.ytd" multiple className="hidden" onChange={(e) => { void addFiles(e.target.files); e.target.value = '' }} />
            </label>
            <p className="text-[10.5px] text-sand/35">Nome do jogo (jbib_000_u.ydd) já define slot e gênero. Ou mande do Explorer.</p>
          </div>
          <div className="flex items-center gap-1 border-b border-sand/10 px-2 py-1.5 text-[11px]">
            {([['all', 'Todos'], ...GENDERS] as Array<[Gender | 'all', string]>).map(([g, l]) => (
              <button key={g} type="button" onClick={() => setGenderFilter(g)} className={`h-6 px-2 ${genderFilter === g ? 'bg-wine text-sand' : 'text-sand/50 hover:text-sand'}`}>{l}</button>
            ))}
            <button type="button" onClick={() => setChecked(new Set(visible.map((p) => p.id)))} className="ml-auto h-6 px-1.5 text-sand/50 hover:text-sand">Selecionar visíveis</button>
            {checked.size ? <button type="button" onClick={() => setChecked(new Set())} className="h-6 px-1.5 text-sand/40 hover:text-sand">limpar</button> : null}
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {visible.map((p) => (
              <li key={p.id} className={`flex h-7 items-center gap-2 border-b border-sand/5 px-2 font-mono text-[11px] ${p.id === selId ? 'bg-wine/25 text-sand' : 'text-sand/65 hover:bg-sand/5'}`}>
                <input type="checkbox" checked={checked.has(p.id)} aria-label={`Exportar ${p.name}`} className="size-3 accent-wine"
                  onChange={(e) => setChecked((c) => { const n = new Set(c); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n })} />
                <button type="button" onClick={() => { setSelId(p.id); setTexIndex(0) }} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  <span className="w-3 text-sand/40">{p.gender === 'mp_m_freemode_01' ? 'M' : 'F'}</span>
                  <span className="w-20">{p.slot}_{pad3(numbers.get(p.id) ?? 0)}</span>
                  <span className="truncate font-sans text-sand/40">{p.name}</span>
                </button>
                <span className="text-sand/30">{p.textures.length}</span>
              </li>
            ))}
            {project.pieces.length === 0 ? <li className="px-3 py-4 text-xs text-sand/35">Nenhuma peça. Adicione .ydd/.ytd ou envie do VELLUM Explorer.</li> : null}
          </ul>
          <p className="border-t border-sand/10 px-2 py-1 font-mono text-[10.5px] text-sand/35"><kbd>Ctrl J</kbd> duplica · <kbd>Del</kbd> remove</p>
        </aside>

        <Viewer piece={sel} texIndex={texIndex} setMsg={setMsg} onTexturePng={(png) => sel && setPiece(sel.id, (p) => ({ ...p, textures: p.textures.map((t, i) => (i === texIndex ? { ...t, png } : t)) }))} />

        <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-sand/10 bg-[#070707] text-xs">
          {sel ? (
            <div className="flex flex-col gap-3 p-3">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-sand/45">Propriedades</p>
              <label className="flex flex-col gap-1 text-sand/55">Nome<input value={sel.name} onChange={(e) => setPiece(sel.id, (p) => ({ ...p, name: e.target.value }))} className={input} /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-sand/55">Gênero
                  <select value={sel.gender} onChange={(e) => setPiece(sel.id, (p) => ({ ...p, gender: e.target.value as Gender }))} className={input}>
                    {GENDERS.map(([g, l]) => <option key={g} value={g}>{l}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sand/55">Slot
                  <select value={sel.slot} onChange={(e) => setPiece(sel.id, (p) => ({ ...p, slot: e.target.value as Slot }))} className={input}>
                    {SLOTS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
              </div>
              <p className="font-mono text-[11px] text-sand/50">Drawable {pad3(numbers.get(sel.id) ?? 0)} (automático pela ordem)</p>
              <label className="flex flex-col gap-1 text-sand/55">pedComponentFlags
                <input type="number" min={0} value={sel.flags} onChange={(e) => setPiece(sel.id, (p) => ({ ...p, flags: Math.max(0, Number(e.target.value) || 0) }))} className={`${input} font-mono`} />
              </label>
              <p className="mt-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-sand/45">Variações de textura</p>
              <ul className="flex flex-col border border-sand/10">
                {sel.textures.map((t, i) => (
                  <li key={t.id} className={`flex h-7 items-center gap-2 border-b border-sand/5 px-2 last:border-0 ${i === texIndex ? 'bg-wine/20' : ''}`}>
                    <button type="button" onClick={() => setTexIndex(i)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <span className="font-mono text-sand">{letter(i)}</span>
                      <span className="truncate text-sand/50">{t.name}</span>
                      {t.png ? <span className="text-[10px] text-champagne">editada</span> : null}
                    </button>
                    <button type="button" onClick={() => setPiece(sel.id, (p) => ({ ...p, textures: p.textures.filter((x) => x.id !== t.id) }))} className="text-[10px] text-sand/35 hover:text-sand">remover</button>
                  </li>
                ))}
                {sel.textures.length === 0 ? <li className="px-2 py-2 text-sand/35">Sem textura.</li> : null}
              </ul>
              <label className={`${btn} inline-flex cursor-pointer items-center justify-center`}>
                + Variação (.ytd)
                <input type="file" accept=".ytd" multiple className="hidden" onChange={async (e) => {
                  const files = Array.from(e.target.files ?? [])
                  e.target.value = ''
                  const add = await Promise.all(files.map(async (f) => ({ id: newId(), name: f.name, data: new Uint8Array(await f.arrayBuffer()) })))
                  setPiece(sel.id, (p) => ({ ...p, textures: [...p.textures, ...add] }))
                }} />
              </label>
            </div>
          ) : <p className="p-3 text-sand/35">Selecione uma peça.</p>}
        </aside>
      </div>
    </div>
  )
}

function Viewer({ piece, texIndex, setMsg, onTexturePng }: { piece: ClothPiece | null; texIndex: number; setMsg: (s: string | null) => void; onTexturePng: (png: Uint8Array) => void }) {
  const host = useRef<HTMLDivElement>(null)
  const uvCanvas = useRef<HTMLCanvasElement>(null)
  const viewer = useRef<MiniViewer | null>(null)
  const root = useRef<import('three').Object3D | null>(null)
  const [spin, setSpin] = useState(false)
  const [light, setLight] = useState(2.4)
  const [lightOn, setLightOn] = useState(true)
  const [face, setFace] = useState<number | null>(null)
  const [watching, setWatching] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const tris = useRef<Float32Array[]>([])

  useEffect(() => {
    if (!host.current) return
    const v = new MiniViewer(host.current)
    v.onFace = setFace
    viewer.current = v
    return () => v.dispose()
  }, [])
  useEffect(() => { if (viewer.current) viewer.current.autoRotate = spin }, [spin])
  useEffect(() => { viewer.current?.setLight(light, lightOn) }, [light, lightOn])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target
      if (el instanceof HTMLElement && el.matches('input,textarea,select,button')) return
      if (e.code === 'Space') { e.preventDefault(); setSpin((s) => !s) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Carrega a peça com a variação escolhida.
  const tex = piece?.textures[texIndex]
  useEffect(() => {
    let cancelled = false
    setLoaded(false)
    setFace(null)
    setWatching(null)
    viewer.current?.clear()
    root.current = null
    if (!piece) return
    void (async () => {
      try {
        const glb = await api.ydrToGlb(piece.ydd.data, tex?.data)
        if (cancelled) return
        const obj = await viewer.current?.loadGlb(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer)
        root.current = obj ?? null
        tris.current = obj ? uvTriangles(obj) : []
        if (tex?.png) viewer.current?.setTexture(tex.png)
        setLoaded(true)
      } catch (e) { if (!cancelled) setMsg(errorMessage(e)) }
    })()
    return () => { cancelled = true }
  }, [piece?.id, piece?.ydd, tex?.id, tex?.data]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (uvCanvas.current) drawUv(uvCanvas.current, loaded ? tris.current : [], { size: 512, highlight: face === null ? undefined : new Set([face]) })
  }, [loaded, face])

  // Live-sync: o editor externo salvou (Ctrl+S) → recarrega a textura no 3D.
  useEffect(() => {
    if (!watching) return
    let last = 0
    let stop = false
    const tick = async () => {
      try {
        const m = await api.explorer.modified(watching)
        if (last && m !== last) {
          const png = await api.explorer.readFile(watching)
          viewer.current?.setTexture(png)
          onTexturePng(png)
        }
        last = m
      } catch { /* arquivo sumiu: espera */ }
      if (!stop) setTimeout(() => void tick(), 1000)
    }
    void tick()
    return () => { stop = true }
  }, [watching]) // eslint-disable-line react-hooks/exhaustive-deps

  const editTexture = async () => {
    if (!piece || !tex || !root.current) return
    try {
      const base = `${piece.slot}_${piece.id}_${letter(texIndex)}`
      const png = tex.png ?? await api.explorer.ytdTexture(tex.data, 0, 'png')
      await api.explorer.openForEdit(`${base}_uv`, await uvPng(root.current, 2048))
      const path = await api.explorer.openForEdit(base, png)
      setWatching(path)
      setMsg(`Editando ${path}. Coloque o ${base}_uv.png como camada por cima. Cada Ctrl+S atualiza o 3D.`)
    } catch (e) { setMsg(errorMessage(e)) }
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

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-sand/10 px-2 text-[11px] text-sand/60">
        <button type="button" onClick={() => setSpin((s) => !s)} aria-pressed={spin} className={`${btn} ${spin ? 'border-wine bg-wine/40' : ''}`}>Girar <kbd className="font-mono text-sand/40">Espaço</kbd></button>
        <label className="flex items-center gap-1"><input type="checkbox" checked={lightOn} onChange={(e) => setLightOn(e.target.checked)} className="size-3 accent-wine" />Luz</label>
        <input type="range" min={0} max={6} step={0.1} value={light} onChange={(e) => setLight(Number(e.target.value))} aria-label="Intensidade da luz" className="w-24 accent-wine" />
        <span className="mx-1 h-4 w-px bg-sand/15" />
        <span>Print PNG:</span>
        {(['front', 'back', 'current'] as const).map((v) => (
          <button key={v} type="button" disabled={!loaded} onClick={() => void capture(v)} className={btn}>{v === 'front' ? 'Frente' : v === 'back' ? 'Verso' : 'Ângulo atual'}</button>
        ))}
        <button type="button" disabled={!loaded || !tex} onClick={() => void editTexture()} className={`${btn} ml-auto border-wine`}>Editar textura</button>
        {watching ? <span className="flex items-center gap-1 text-sand"><span aria-hidden="true" className="size-1.5 bg-wine" />live-sync</span> : null}
      </div>
      <div className="flex min-h-0 flex-1">
        <div ref={host} className="relative min-w-0 flex-1 bg-black" />
        <div className="flex w-[17rem] shrink-0 flex-col border-l border-sand/10 bg-[#070707]">
          <p className="flex h-7 items-center px-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-sand/45">UV {face !== null ? `· face ${face}` : ''}</p>
          <canvas ref={uvCanvas} width={512} height={512} className="aspect-square w-full border-y border-sand/10 bg-black" aria-label="Mapa UV" />
          <p className="p-2 text-[10.5px] text-sand/35">Clique numa face no 3D para destacar no UV. Esquerdo gira, scroll zoom, meio move, Shift+meio sobe/desce.</p>
        </div>
      </div>
    </div>
  )
}
