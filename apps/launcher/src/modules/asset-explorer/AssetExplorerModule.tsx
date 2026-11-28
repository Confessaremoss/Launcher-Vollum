// VELLUM Explorer: pastas do disco, .rpf (chaves do GTA5.exe do próprio usuário),
// prévia 3D de .ydd/.ydr, inspeção de .ytd e catálogo pesquisável das roupas base.
import { useEffect, useRef, useState } from 'react'
import { api } from '../../api'
import { errorMessage } from '../../messages'
import { getGtaPath } from '../../app/environment'
import { MiniViewer } from '../../core/viewport/MiniViewer'
import { toObj, uvPng } from '../../core/export/meshExport'
import { zip, type ZipEntry } from '../../animator/export/zip'
import { GENDERS, SLOT_LABEL, parseClothName, pad3, type Gender, type Slot } from '../clothing/names'
import { clothStore, newId } from '../clothing/store'

type Source = { kind: 'dir'; path: string } | { kind: 'rpf'; path: string; inner: string }
type Selected = { name: string; src: Source; ytdSrc?: Source; extraYtds?: Source[]; gender?: Gender; slot?: Slot; drawable?: number }

const sep = (p: string) => (p.includes('\\') ? '\\' : '/')
const join = (a: string, b: string) => (a.endsWith('\\') || a.endsWith('/') ? a + b : a + sep(a) + b)
const ext = (n: string) => n.toLowerCase().split('.').pop() ?? ''

async function readSource(s: Source): Promise<Uint8Array> {
  return s.kind === 'dir' ? api.explorer.readFile(s.path) : api.explorer.rpfRead(s.path, s.inner)
}

const CATS: Array<[Slot, string]> = [
  ['jbib', 'Jaquetas'], ['accs', 'Camisetas'], ['task', 'Coletes'], ['lowr', 'Calças'], ['feet', 'Calçados'], ['berd', 'Máscaras'],
  ['hair', 'Cabelos'], ['head', 'Cabeça'], ['teef', 'Acessórios de pescoço'], ['hand', 'Mãos e bolsas'], ['decl', 'Decalques'], ['uppr', 'Braços'],
  ['p_head', 'Chapéus'], ['p_eyes', 'Óculos'], ['p_ears', 'Brincos'], ['p_lwrist', 'Relógios'], ['p_rwrist', 'Pulseiras'],
]

type CatalogItem = { gender: Gender; slot: Slot; drawable: number; ydd: string; ytds: string[] }

/** VELLUM Explorer: só o catálogo das roupas nativas do GTA V, com prévia 3D ao clicar. */
export function AssetExplorerModule() {
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [selected, setSelected] = useState<Selected | null>(null)
  const [items, setItems] = useState<CatalogItem[]>([])
  const [dir, setDir] = useState('')
  const [q, setQ] = useState('')
  const [gender, setGender] = useState<Gender>('mp_m_freemode_01')
  const [slot, setSlot] = useState<Slot>('jbib')
  const [loaded, setLoaded] = useState(false)

  const load = async (): Promise<number> => {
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
    out.sort((a, b) => a.drawable - b.drawable)
    setItems(out)
    setLoaded(true)
    return out.length
  }

  const index = async () => {
    const gta = getGtaPath()
    if (!gta) return setMsg('Configure a pasta do GTA V na barra de status do Início.')
    try {
      if (!(await api.explorer.hasKeys())) {
        setBusy('Lendo as chaves do seu GTA5.exe…')
        await api.explorer.loadKeys(gta)
      }
      setBusy('Montando o catálogo das roupas do GTA V. Só na primeira vez; leva alguns minutos…')
      await api.explorer.indexCatalog(join(gta, 'x64v.rpf'))
      const n = await load()
      setMsg(`${n} roupas no catálogo.`)
    } catch (e) { setMsg(errorMessage(e)) } finally { setBusy(null) }
  }

  // Abre o catálogo; se estiver vazio e o GTA já estiver configurado, monta sozinho.
  useEffect(() => {
    void (async () => {
      const n = await load().catch(() => 0)
      if (n === 0 && getGtaPath()) await index()
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const query = q.trim().toLowerCase()
  const mine = items.filter((i) => i.gender === gender)
  const shown = mine.filter((i) => (query ? `${i.slot}_${pad3(i.drawable)} ${SLOT_LABEL[i.slot]}`.toLowerCase().includes(query) : i.slot === slot))
  const src = (i: CatalogItem, f: string): Source => ({ kind: 'dir', path: join(join(dir, i.gender), f) })
  const pick = (i: CatalogItem) => setSelected({ name: i.ydd, src: src(i, i.ydd), ytdSrc: i.ytds[0] ? src(i, i.ytds[0]) : undefined, extraYtds: i.ytds.map((t) => src(i, t)), gender: i.gender, slot: i.slot, drawable: i.drawable })

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-10 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <span className="text-[13px] font-semibold text-sand">VELLUM Explorer</span>
        <span className="font-mono text-[11px] text-sand/40">roupas nativas do GTA V</span>
      </header>
      {busy ? <p role="status" className="border-b border-sand/10 bg-wine/15 px-3 py-1.5 text-xs text-sand">{busy}</p> : null}
      {msg ? <p role="status" className="flex border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75">{msg}<button type="button" className="ml-auto text-sand/40 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-80 shrink-0 flex-col border-r border-sand/10 bg-[#070707]">
          <div className="grid grid-cols-2 border-b border-sand/10" role="group" aria-label="Personagem">
            {GENDERS.map(([g, l]) => (
              <button key={g} type="button" aria-pressed={gender === g} onClick={() => setGender(g)} className={`h-9 text-xs ${gender === g ? 'bg-wine text-sand' : 'text-sand/55 hover:text-sand'}`}>{l}</button>
            ))}
          </div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar (ex.: jbib_015, calça)" aria-label="Buscar roupas"
            className="h-9 border-b border-sand/10 bg-black px-3 text-xs text-sand outline-none placeholder:text-sand/30 focus:border-wine" />
          <div className="flex min-h-0 flex-1">
            {!query ? (
              <ul className="w-36 shrink-0 overflow-y-auto border-r border-sand/10 py-1">
                {CATS.map(([s, l]) => {
                  const n = mine.filter((i) => i.slot === s).length
                  if (!n && loaded) return null
                  return (
                    <li key={s}>
                      <button type="button" onClick={() => setSlot(s)} className={`flex h-8 w-full flex-col justify-center border-l-2 px-2 text-left ${slot === s ? 'border-wine bg-wine/15 text-sand' : 'border-transparent text-sand/60 hover:text-sand'}`}>
                        <span className="text-xs">{l}</span>
                        <span className="font-mono text-[10px] text-sand/35">{s} · {n}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : null}
            <ul className="min-h-0 flex-1 overflow-y-auto font-mono text-[11px]">
              {shown.slice(0, 1500).map((i) => {
                const active = selected?.name === i.ydd && selected.gender === i.gender
                return (
                  <li key={`${i.gender}/${i.ydd}`}>
                    <button type="button" onClick={() => pick(i)} className={`flex h-7 w-full items-center gap-2 px-3 text-left ${active ? 'bg-sand/10 text-sand' : 'text-sand/65 hover:bg-sand/5 hover:text-sand'}`}>
                      <span>{i.slot}_{pad3(i.drawable)}</span>
                      <span className="ml-auto text-sand/30">{i.ytds.length} tex.</span>
                    </button>
                  </li>
                )
              })}
              {loaded && items.length === 0 && !busy ? (
                <li className="flex flex-col gap-2 px-3 py-4 font-sans text-xs text-sand/45">
                  {getGtaPath() ? 'Catálogo ainda não montado.' : 'Configure a pasta do GTA V no Início para carregar as roupas.'}
                  {getGtaPath() ? <button type="button" onClick={() => void index()} className="h-7 w-fit border border-wine px-3 text-sand hover:bg-wine/30">Montar catálogo</button> : null}
                </li>
              ) : null}
            </ul>
          </div>
          <p className="border-t border-sand/10 px-3 py-1 font-mono text-[10.5px] text-sand/35">{mine.length} peças {gender === 'mp_m_freemode_01' ? 'masculinas' : 'femininas'}</p>
        </aside>
        <Preview selected={selected} setMsg={setMsg} />
      </div>
    </div>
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

  const sendToStudio = async () => {
    const d = data.current
    if (!selected || !d.model || !selected.slot || !selected.gender) return
    try {
      const textures = await Promise.all((selected.extraYtds ?? []).map(async (t) => ({ id: newId(), name: (t.kind === 'dir' ? t.path.split(/[\\/]/).pop() : t.inner) ?? 'textura.ytd', data: await readSource(t) })))
      const name = `${selected.slot}_${pad3(selected.drawable ?? 0)}`
      clothStore.update((p) => ({ ...p, pieces: [...p.pieces, { id: newId(), name, gender: selected.gender!, slot: selected.slot!, ydd: { name: selected.name, data: d.model! }, textures, flags: 0 }] }))
      setMsg(`${name} foi para o Cloth Studio com ${textures.length} textura(s).`)
    } catch (e) { setMsg(errorMessage(e)) }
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
        <button type="button" disabled={!data.current.root || !selected?.slot} onClick={() => void sendToStudio()} className="h-7 border border-sand/25 px-3 text-sand hover:border-wine disabled:opacity-30">Enviar para o Cloth Studio</button>
        <button type="button" disabled={!data.current.root} onClick={() => void exportPiece()} className="h-7 border border-wine bg-wine px-3 text-sand hover:bg-[#99002a] disabled:opacity-30">Exportar (.ydd/.ytd, .obj, UV)</button>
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
