// VELLUM Explorer: pastas do disco, .rpf (chaves do GTA5.exe do próprio usuário),
// prévia 3D de .ydd/.ydr, inspeção de .ytd e catálogo pesquisável das roupas base.
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../api'
import { errorMessage } from '../../messages'
import { getGtaPath } from '../../app/environment'
import { MiniViewer } from '../../core/viewport/MiniViewer'
import { toObj, uvPng } from '../../core/export/meshExport'
import { zip, type ZipEntry } from '../../animator/export/zip'
import { COMPONENTS, GENDERS, PROPS, SLOT_LABEL, parseClothName, pad3, type Gender, type Slot } from '../clothing/names'
import { clothStore, newId } from '../clothing/store'

type Source = { kind: 'dir'; path: string } | { kind: 'rpf'; path: string; inner: string }
type Entry = { name: string; isDir: boolean; size: number; src: Source }
type Selected = { name: string; src: Source; ytdSrc?: Source }

const sep = (p: string) => (p.includes('\\') ? '\\' : '/')
const join = (a: string, b: string) => (a.endsWith('\\') || a.endsWith('/') ? a + b : a + sep(a) + b)
const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const ext = (n: string) => n.toLowerCase().split('.').pop() ?? ''

async function readSource(s: Source): Promise<Uint8Array> {
  return s.kind === 'dir' ? api.explorer.readFile(s.path) : api.explorer.rpfRead(s.path, s.inner)
}

/** .ytd com o mesmo nome base (jbib_000_u.ydd → jbib_diff_000_a_uni.ytd). */
function matchingYtd(name: string, siblings: readonly Entry[]): Entry | undefined {
  const p = parseClothName(name)
  if (p) return siblings.find((e) => { const q = parseClothName(e.name); return q?.kind === 'ytd' && q.slot === p.slot && q.drawable === p.drawable })
  const base = name.replace(/\.(ydd|ydr)$/i, '').toLowerCase()
  return siblings.find((e) => e.name.toLowerCase() === `${base}.ytd`)
}

export function AssetExplorerModule() {
  const [tab, setTab] = useState<'files' | 'catalog'>('files')
  const [keys, setKeys] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [selected, setSelected] = useState<Selected | null>(null)

  useEffect(() => { void api.explorer.hasKeys().then(setKeys).catch(() => setKeys(false)) }, [])

  const loadKeys = async () => {
    const gta = getGtaPath()
    if (!gta) return setMsg('Configure a pasta do GTA V na barra de status do Início primeiro.')
    setBusy('Lendo as chaves do seu GTA5.exe…')
    try { setKeys(await api.explorer.loadKeys(gta)); setMsg('Chaves carregadas. Os .rpf do jogo já abrem.') } catch (e) { setMsg(errorMessage(e)) } finally { setBusy(null) }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-10 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <span className="text-[13px] font-semibold text-sand">VELLUM Explorer</span>
        <nav className="flex h-full" aria-label="Seções">
          {([['files', 'Arquivos'], ['catalog', 'Catálogo de roupas']] as const).map(([t, l]) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`h-full px-3 text-xs ${tab === t ? 'border-b-2 border-wine text-sand' : 'text-sand/50 hover:text-sand'}`}>{l}</button>
          ))}
        </nav>
        <span className="ml-auto flex items-center gap-2 font-mono text-[11px] text-sand/50">
          <span aria-hidden="true" className={`size-1.5 ${keys ? 'bg-sand/70' : 'bg-wine'}`} />
          {keys ? 'chaves do GTA carregadas' : 'sem chaves (só .rpf sem criptografia)'}
          {!keys ? <button type="button" onClick={() => void loadKeys()} className="h-6 border border-sand/20 px-2 text-sand hover:border-wine">Carregar do GTA5.exe</button> : null}
        </span>
      </header>
      {busy ? <p role="status" className="border-b border-sand/10 bg-wine/15 px-3 py-1.5 text-xs text-sand">{busy}</p> : null}
      {msg ? <p role="status" className="flex border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75">{msg}<button type="button" className="ml-auto text-sand/40 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      <div className="flex min-h-0 flex-1">
        <div className="flex w-[26rem] shrink-0 flex-col border-r border-sand/10">
          {tab === 'files'
            ? <FileBrowser onSelect={setSelected} setBusy={setBusy} setMsg={setMsg} />
            : <Catalog onSelect={setSelected} setBusy={setBusy} setMsg={setMsg} keys={keys} />}
        </div>
        <Preview selected={selected} setMsg={setMsg} />
      </div>
    </div>
  )
}

function FileBrowser({ onSelect, setBusy, setMsg }: { onSelect: (s: Selected) => void; setBusy: (s: string | null) => void; setMsg: (s: string | null) => void }) {
  const [path, setPath] = useState(() => getGtaPath())
  const [entries, setEntries] = useState<Entry[]>([])
  const [rpf, setRpf] = useState<{ path: string; files: Array<{ path: string; size: number }> } | null>(null)
  const [filter, setFilter] = useState('')

  const openDir = async (p: string) => {
    if (!p) return
    try {
      const list = await api.explorer.listDir(p)
      setRpf(null)
      setPath(p)
      setEntries(list.map((e) => ({ name: e.name, isDir: e.is_dir, size: e.size, src: { kind: 'dir', path: join(p, e.name) } })))
    } catch (e) { setMsg(errorMessage(e)) }
  }
  useEffect(() => { if (path) void openDir(path) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const openRpf = async (p: string) => {
    setBusy('Abrindo o .rpf…')
    try { setRpf({ path: p, files: await api.explorer.rpfOpen(p) }); setFilter('') } catch (e) { setMsg(errorMessage(e)) } finally { setBusy(null) }
  }
  const up = () => {
    if (rpf) return setRpf(null)
    const s = sep(path)
    const parent = path.replace(/[\\/]+$/, '').split(/[\\/]/).slice(0, -1).join(s)
    if (parent) void openDir(/^[a-zA-Z]:$/.test(parent) ? parent + '\\' : parent)
  }

  const shown: Entry[] = useMemo(() => {
    const q = filter.trim().toLowerCase()
    if (rpf) return rpf.files.filter((f) => !q || f.path.toLowerCase().includes(q)).slice(0, 3000)
      .map((f) => ({ name: f.path, isDir: false, size: f.size, src: { kind: 'rpf', path: rpf.path, inner: f.path } }))
    return entries.filter((e) => !q || e.name.toLowerCase().includes(q))
  }, [entries, rpf, filter])

  const click = (e: Entry) => {
    if (e.isDir && e.src.kind === 'dir') return void openDir(e.src.path)
    if (e.src.kind === 'dir' && ext(e.name) === 'rpf') return void openRpf(e.src.path)
    const x = ext(e.name)
    if (x === 'ydd' || x === 'ydr' || x === 'ytd') {
      const base = e.name.split('/').pop() ?? e.name
      const dir = e.name.includes('/') ? e.name.slice(0, e.name.lastIndexOf('/') + 1) : ''
      const siblings = rpf ? shown.filter((s) => s.name.startsWith(dir)).map((s) => ({ ...s, name: s.name.slice(dir.length) })) : entries
      const ytd = x === 'ytd' ? undefined : matchingYtd(base, siblings)
      onSelect({ name: base, src: e.src, ytdSrc: ytd?.src })
    }
  }

  return (
    <>
      <form onSubmit={(e) => { e.preventDefault(); void openDir(path) }} className="flex gap-1 border-b border-sand/10 p-2">
        <button type="button" onClick={up} title="Subir" className="h-7 border border-sand/15 px-2 text-xs text-sand hover:border-sand/40">..</button>
        <input value={rpf ? rpf.path : path} onChange={(e) => setPath(e.target.value)} readOnly={!!rpf} aria-label="Pasta" placeholder="C:\…\Grand Theft Auto V ou pasta de dump/resource"
          className="h-7 min-w-0 flex-1 border border-sand/15 bg-black px-2 font-mono text-[11px] text-sand outline-none focus:border-wine" />
        {!rpf ? <button type="submit" className="h-7 border border-sand/15 px-2 text-xs text-sand hover:border-wine">Abrir</button> : null}
      </form>
      <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrar (ex.: jbib, .ytd)" aria-label="Filtrar"
        className="h-7 border-b border-sand/10 bg-black px-2 text-xs text-sand outline-none placeholder:text-sand/30" />
      <ul className="min-h-0 flex-1 overflow-y-auto py-1 font-mono text-[11px]">
        {shown.map((e) => (
          <li key={e.src.kind === 'rpf' ? e.src.inner : e.src.path}>
            <button type="button" onClick={() => click(e)} className="flex h-6 w-full items-center gap-2 px-2 text-left text-sand/70 hover:bg-sand/5 hover:text-sand">
              <span aria-hidden="true" className={`size-1.5 shrink-0 ${e.isDir ? 'bg-sand/50' : ext(e.name) === 'rpf' ? 'bg-wine' : 'border border-sand/30'}`} />
              <span className="min-w-0 flex-1 truncate">{e.name}</span>
              {!e.isDir ? <span className="text-sand/30">{kb(e.size)}</span> : null}
            </button>
          </li>
        ))}
        {shown.length === 0 ? <li className="px-3 py-4 text-sand/35">Vazio. Digite uma pasta acima (GTA V, dump ou resource do FiveM).</li> : null}
      </ul>
    </>
  )
}

type CatalogItem = { gender: Gender; slot: Slot; drawable: number; ydd: string; ytds: string[] }

function Catalog({ onSelect, setBusy, setMsg, keys }: { onSelect: (s: Selected) => void; setBusy: (s: string | null) => void; setMsg: (s: string | null) => void; keys: boolean }) {
  const [items, setItems] = useState<CatalogItem[]>([])
  const [dir, setDir] = useState('')
  const [q, setQ] = useState('')
  const [gender, setGender] = useState<Gender | 'all'>('all')
  const [slot, setSlot] = useState<Slot | 'all'>('all')

  const load = async () => {
    try {
      const root = await api.explorer.catalogDir()
      setDir(root)
      const out: CatalogItem[] = []
      for (const [g] of GENDERS) {
        const list = await api.explorer.listDir(join(root, g)).catch(() => [])
        const ytds = list.filter((f) => f.name.endsWith('.ytd'))
        for (const f of list) {
          const p = parseClothName(f.name)
          if (!p || p.kind !== 'ydd') continue
          out.push({ gender: g, slot: p.slot, drawable: p.drawable, ydd: f.name, ytds: ytds.filter((t) => { const r = parseClothName(t.name); return r?.slot === p.slot && r.drawable === p.drawable }).map((t) => t.name) })
        }
      }
      setItems(out)
    } catch (e) { setMsg(errorMessage(e)) }
  }
  useEffect(() => { void load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const index = async () => {
    const gta = getGtaPath()
    if (!gta) return setMsg('Configure a pasta do GTA V na barra de status do Início.')
    if (!keys) return setMsg('Carregue as chaves do GTA5.exe primeiro (botão no topo).')
    setBusy('Indexando as roupas base do x64v.rpf. Isso lê o archive inteiro e pode levar alguns minutos…')
    try {
      const n = await api.explorer.indexCatalog(join(gta, 'x64v.rpf'))
      setMsg(`${n} arquivos de roupa base no catálogo.`)
      await load()
    } catch (e) { setMsg(errorMessage(e)) } finally { setBusy(null) }
  }

  const shown = items.filter((i) => (gender === 'all' || i.gender === gender) && (slot === 'all' || i.slot === slot)
    && (!q.trim() || `${i.slot}_${pad3(i.drawable)} ${SLOT_LABEL[i.slot]}`.toLowerCase().includes(q.trim().toLowerCase())))
  const src = (i: CatalogItem, f: string): Source => ({ kind: 'dir', path: join(join(dir, i.gender), f) })

  const sendToStudio = async (i: CatalogItem) => {
    try {
      const ydd = await api.explorer.readFile(join(join(dir, i.gender), i.ydd))
      const textures = await Promise.all(i.ytds.map(async (t) => ({ id: newId(), name: t, data: await api.explorer.readFile(join(join(dir, i.gender), t)) })))
      clothStore.update((p) => ({ ...p, pieces: [...p.pieces, { id: newId(), name: `${i.slot}_${pad3(i.drawable)}`, gender: i.gender, slot: i.slot, ydd: { name: i.ydd, data: ydd }, textures, flags: 0 }] }))
      setMsg(`${i.slot}_${pad3(i.drawable)} foi para o Cloth Studio.`)
    } catch (e) { setMsg(errorMessage(e)) }
  }

  return (
    <>
      <div className="flex flex-wrap gap-1 border-b border-sand/10 p-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar (jbib_015, calça…)" aria-label="Pesquisar roupas"
          className="h-7 min-w-0 flex-1 border border-sand/15 bg-black px-2 text-xs text-sand outline-none focus:border-wine" />
        <select value={gender} onChange={(e) => setGender(e.target.value as Gender | 'all')} aria-label="Gênero" className="h-7 border border-sand/15 bg-black px-1 text-xs text-sand">
          <option value="all">Todos</option>
          {GENDERS.map(([g, l]) => <option key={g} value={g}>{l}</option>)}
        </select>
        <select value={slot} onChange={(e) => setSlot(e.target.value as Slot | 'all')} aria-label="Categoria" className="h-7 border border-sand/15 bg-black px-1 text-xs text-sand">
          <option value="all">Categoria</option>
          {[...COMPONENTS, ...PROPS].map((s) => <option key={s} value={s}>{s} · {SLOT_LABEL[s]}</option>)}
        </select>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto font-mono text-[11px]">
        {shown.slice(0, 2000).map((i) => (
          <li key={`${i.gender}/${i.ydd}`} className="group flex h-7 items-center gap-2 border-b border-sand/5 px-2 hover:bg-sand/5">
            <button type="button" onClick={() => onSelect({ name: i.ydd, src: src(i, i.ydd), ytdSrc: i.ytds[0] ? src(i, i.ytds[0]) : undefined })} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sand/75 hover:text-sand">
              <span className="w-6 text-sand/40">{i.gender === 'mp_m_freemode_01' ? 'M' : 'F'}</span>
              <span className="w-24">{i.slot}_{pad3(i.drawable)}</span>
              <span className="truncate font-sans text-sand/40">{SLOT_LABEL[i.slot]} · {i.ytds.length} tex.</span>
            </button>
            <button type="button" onClick={() => void sendToStudio(i)} className="h-5 border border-sand/15 px-1.5 text-[10px] text-sand/60 opacity-0 hover:border-wine hover:text-sand group-hover:opacity-100 focus:opacity-100">→ Cloth Studio</button>
          </li>
        ))}
        {items.length === 0 ? (
          <li className="flex flex-col gap-2 px-3 py-4 font-sans text-xs text-sand/45">
            Catálogo vazio. O VELLUM lê as roupas base (mp_m e mp_f_freemode_01) do seu x64v.rpf e guarda uma cópia local para pesquisar rápido.
            <button type="button" onClick={() => void index()} className="h-7 w-fit border border-wine px-3 text-sand hover:bg-wine/30">Indexar roupas base</button>
          </li>
        ) : null}
      </ul>
      <p className="border-t border-sand/10 px-2 py-1 font-mono text-[10.5px] text-sand/35">{shown.length} de {items.length} peças</p>
    </>
  )
}

function Preview({ selected, setMsg }: { selected: Selected | null; setMsg: (s: string | null) => void }) {
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<MiniViewer | null>(null)
  const [textures, setTextures] = useState<Array<{ name: string; width: number; height: number; format: string; levels: number; url: string }>>([])
  const [loading, setLoading] = useState(false)
  const data = useRef<{ model?: Uint8Array; ytd?: Uint8Array; root?: import('three').Object3D }>({})

  useEffect(() => {
    if (!host.current) return
    const v = new MiniViewer(host.current)
    viewer.current = v
    return () => v.dispose()
  }, [])

  useEffect(() => {
    if (!selected) return
    let cancelled = false
    setLoading(true)
    setTextures([])
    viewer.current?.clear()
    data.current = {}
    void (async () => {
      try {
        const bytes = await readSource(selected.src)
        const isYtd = ext(selected.name) === 'ytd'
        const ytd = isYtd ? bytes : selected.ytdSrc ? await readSource(selected.ytdSrc).catch(() => undefined) : undefined
        if (!isYtd) {
          const glb = await api.ydrToGlb(bytes, ytd)
          const root = await viewer.current?.loadGlb(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer)
          data.current = { model: bytes, ytd, root }
        } else data.current = { ytd }
        if (ytd) {
          const info = await api.explorer.ytdInfo(ytd)
          const withUrls = await Promise.all(info.map(async (t, i) => {
            const png = await api.explorer.ytdTexture(ytd, i, 'png').catch(() => null)
            return { ...t, url: png ? URL.createObjectURL(new Blob([png], { type: 'image/png' })) : '' }
          }))
          if (!cancelled) setTextures(withUrls)
          const diff = Math.max(0, info.findIndex((t) => /diff/i.test(t.name)))
          const root = data.current.root
          if (root && info.length) {
            const png = await api.explorer.ytdTexture(ytd, diff, 'png').catch(() => null)
            if (png && !cancelled) viewer.current?.setTexture(png, root)
          }
        }
      } catch (e) { setMsg(errorMessage(e)) } finally { if (!cancelled) setLoading(false) }
    })()
    return () => { cancelled = true }
  }, [selected, setMsg])

  const saveZip = async (name: string, entries: ZipEntry[]) => {
    try { setMsg(`Salvo em ${await api.saveExport(name, zip(entries))}`) } catch (e) { setMsg(errorMessage(e)) }
  }

  const exportPiece = async () => {
    const d = data.current
    if (!selected || !d.model || !d.root) return
    const base = selected.name.replace(/\.(ydd|ydr)$/i, '')
    const { obj, mtl } = toObj(d.root, base)
    const entries: ZipEntry[] = [
      { path: `${base}/${selected.name}`, data: d.model },
      { path: `${base}/${base}.obj`, data: obj },
      { path: `${base}/${base}.mtl`, data: mtl },
      { path: `${base}/${base}_uv.png`, data: await uvPng(d.root) },
    ]
    if (d.ytd) {
      entries.push({ path: `${base}/${selected.ytdSrc ? (selected.ytdSrc.kind === 'rpf' ? selected.ytdSrc.inner.split('/').pop() : selected.ytdSrc.path.split(/[\\/]/).pop()) ?? `${base}.ytd` : `${base}.ytd`}`, data: d.ytd })
      const first = await api.explorer.ytdTexture(d.ytd, 0, 'png').catch(() => null)
      if (first) entries.push({ path: `${base}/${base}_diff.png`, data: first })
    }
    await saveZip(`${base}.zip`, entries)
  }

  const extractTexture = async (i: number, format: 'png' | 'dds') => {
    const ytd = data.current.ytd
    const t = textures[i]
    if (!ytd || !t) return
    await saveZip(`${t.name}_${format}.zip`, [{ path: `${t.name}.${format}`, data: await api.explorer.ytdTexture(ytd, i, format) }])
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-sand/10 px-3 text-xs">
        <span className="truncate font-mono text-sand">{selected?.name ?? 'Selecione um .ydd, .ydr ou .ytd'}</span>
        {loading ? <span className="text-sand/40">carregando…</span> : null}
        <span className="ml-auto" />
        <button type="button" disabled={!data.current.root} onClick={() => void exportPiece()} className="h-7 border border-wine bg-wine px-3 text-sand hover:bg-[#99002a] disabled:opacity-30">Exportar peça (.ydd/.ytd + .obj + UV)</button>
      </div>
      <div ref={host} className="relative min-h-0 flex-1 bg-black" />
      {textures.length ? (
        <div className="flex max-h-48 shrink-0 gap-px overflow-x-auto border-t border-sand/10 bg-sand/10">
          {textures.map((t, i) => (
            <div key={t.name} className="flex w-44 shrink-0 flex-col gap-1 bg-[#070707] p-2">
              {t.url ? <img src={t.url} alt={t.name} className="h-20 w-full object-contain [image-rendering:pixelated]" /> : <div className="h-20 border border-dashed border-sand/15" />}
              <span className="truncate font-mono text-[11px] text-sand">{t.name}</span>
              <span className="font-mono text-[10px] text-sand/45">{t.width}×{t.height} · {t.format} · {t.levels} mips</span>
              <span className="flex gap-1">
                <button type="button" onClick={() => void extractTexture(i, 'png')} className="h-5 flex-1 border border-sand/15 text-[10px] text-sand/70 hover:border-wine">PNG</button>
                <button type="button" onClick={() => void extractTexture(i, 'dds')} className="h-5 flex-1 border border-sand/15 text-[10px] text-sand/70 hover:border-wine">DDS</button>
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
