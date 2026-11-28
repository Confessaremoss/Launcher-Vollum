// VELLUM Explorer: pastas do disco, .rpf (chaves do GTA5.exe do próprio usuário),
// prévia 3D de .ydd/.ydr, inspeção de .ytd e catálogo pesquisável das roupas base.
import { useEffect, useRef, useState } from 'react'
import { api } from '../../api'
import { errorMessage } from '../../messages'
import { listen } from '@tauri-apps/api/event'
import { getGtaPath } from '../../app/environment'
import { loadCatalog, type CatalogItem } from './catalog'
import { MiniViewer } from '../../core/viewport/MiniViewer'
import { toObj, uvPng } from '../../core/export/meshExport'
import { zip, type ZipEntry } from '../../animator/export/zip'
import { GENDERS, SLOT_LABEL, pad3, type Gender, type Slot } from '../clothing/names'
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

type Progress = { step: string; done: number; total: number; files: number; found: number }

/** VELLUM Explorer: só o catálogo das roupas nativas do GTA V (e dumps), com prévia 3D ao clicar. */
export function AssetExplorerModule() {
  const [progress, setProgress] = useState<Progress | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const [selected, setSelected] = useState<Selected | null>(null)
  const [items, setItems] = useState<CatalogItem[]>([])
  const [q, setQ] = useState('')
  const [gender, setGender] = useState<Gender>('mp_m_freemode_01')
  const [slot, setSlot] = useState<Slot>('jbib')
  const [loaded, setLoaded] = useState(false)
  const [running, setRunning] = useState(false)

  const load = async (force = false): Promise<number> => {
    const list = await loadCatalog(force)
    setItems(list)
    setLoaded(true)
    return list.length
  }

  const index = async () => {
    const gta = getGtaPath()
    if (!gta) return setMsg('Configure a pasta do GTA V na barra de status do Início.')
    setRunning(true)
    setErrors([])
    setMsg(null)
    setProgress({ step: 'Lendo as chaves do GTA5.exe', done: 0, total: 1, files: 0, found: 0 })
    const stop = await listen<Progress>('catalog-progress', (e) => setProgress(e.payload)).catch(() => () => {})
    try {
      if (!(await api.explorer.hasKeys())) await api.explorer.loadKeys(gta)
      const report = await api.explorer.indexCatalog(gta)
      const n = await load(true)
      setErrors(report.errors)
      setMsg(n ? `${n} roupas no catálogo (${report.archives} archives lidos).` : 'Nenhuma roupa freemode encontrada. Veja os erros abaixo.')
    } catch (e) {
      setMsg(`Falhou: ${errorMessage(e)}`)
    } finally {
      stop()
      setProgress(null)
      setRunning(false)
    }
  }

  const addDump = async () => {
    const dir = await api.explorer.pickFolder('Pasta de dump / pack de roupas').catch(() => null)
    if (!dir) return
    try {
      const n = await api.explorer.addDump(dir)
      await load(true)
      setMsg(`${n} arquivos de roupa adicionados da pasta.`)
    } catch (e) { setMsg(errorMessage(e)) }
  }

  // Cache primeiro (instantâneo). Vazio e GTA configurado: monta sozinho.
  useEffect(() => {
    void (async () => {
      const n = await load().catch(() => 0)
      if (n === 0 && getGtaPath()) await index()
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const query = q.trim().toLowerCase()
  const mine = items.filter((i) => i.gender === gender)
  const shown = mine.filter((i) => (query ? `${i.slot}_${pad3(i.drawable)} ${SLOT_LABEL[i.slot]} ${i.pack}`.toLowerCase().includes(query) : i.slot === slot))
  const pick = (i: CatalogItem) => setSelected({
    name: i.ydd.name, src: { kind: 'dir', path: i.ydd.path }, ytdSrc: i.ytds[0] ? { kind: 'dir', path: i.ytds[0].path } : undefined,
    extraYtds: i.ytds.map((t) => ({ kind: 'dir', path: t.path })), gender: i.gender, slot: i.slot, drawable: i.drawable,
  })
  const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-10 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <span className="whitespace-nowrap text-[13px] font-semibold text-sand">VELLUM Explorer</span>
        <span className="hidden truncate font-mono text-[11px] text-sand/40 md:inline">roupas nativas do GTA V</span>
        <span className="ml-auto flex shrink-0 gap-1.5">
          <button type="button" onClick={() => void addDump()} disabled={running} className="h-7 whitespace-nowrap border border-sand/20 px-2.5 text-xs text-sand hover:border-wine disabled:opacity-30">+ Pasta de dump</button>
          <button type="button" onClick={() => void index()} disabled={running} className="h-7 whitespace-nowrap border border-sand/20 px-2.5 text-xs text-sand hover:border-wine disabled:opacity-30">{items.length ? 'Reindexar GTA' : 'Montar catálogo'}</button>
        </span>
      </header>
      {progress ? (
        <div role="status" className="border-b border-sand/10 px-3 py-2 text-xs text-sand">
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1 truncate">Indexando {progress.step} ({Math.min(progress.done + 1, progress.total)}/{progress.total})</span>
            <span className="shrink-0 font-mono text-sand/50">{progress.files ? `${progress.files.toLocaleString('pt-BR')} arquivos lidos · ` : ''}{progress.found.toLocaleString('pt-BR')} roupas</span>
          </div>
          <div className="mt-1.5 h-px w-full bg-sand/10"><div className="h-px bg-wine transition-[width]" style={{ width: `${pct}%` }} /></div>
        </div>
      ) : null}
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/40 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      {errors.length ? (
        <details className="border-b border-sand/10 px-3 py-1.5 text-xs text-champagne">
          <summary className="cursor-pointer">{errors.length} archive(s) com erro</summary>
          <ul className="mt-1 max-h-32 overflow-y-auto font-mono text-[10.5px] text-sand/60">{errors.map((e) => <li key={e} className="break-all">{e}</li>)}</ul>
        </details>
      ) : null}
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[clamp(15rem,28vw,20rem)] shrink-0 flex-col border-r border-sand/10 bg-[#070707]">
          <div className="grid grid-cols-2 border-b border-sand/10" role="group" aria-label="Personagem">
            {GENDERS.map(([g, l]) => (
              <button key={g} type="button" aria-pressed={gender === g} onClick={() => setGender(g)} className={`h-9 whitespace-nowrap text-xs ${gender === g ? 'bg-wine text-sand' : 'text-sand/55 hover:text-sand'}`}>{l}</button>
            ))}
          </div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar (ex.: jbib_015, calça)" aria-label="Buscar roupas"
            className="h-9 border-b border-sand/10 bg-black px-3 text-xs text-sand outline-none placeholder:text-sand/30 focus:border-wine" />
          <div className="flex min-h-0 flex-1">
            {!query ? (
              <ul className="w-[42%] min-w-[7.5rem] shrink-0 overflow-y-auto border-r border-sand/10 py-1">
                {CATS.map(([s, l]) => {
                  const n = mine.filter((i) => i.slot === s).length
                  if (!n && loaded) return null
                  return (
                    <li key={s}>
                      <button type="button" onClick={() => setSlot(s)} className={`flex h-9 w-full flex-col justify-center border-l-2 px-2 text-left ${slot === s ? 'border-wine bg-wine/15 text-sand' : 'border-transparent text-sand/60 hover:text-sand'}`}>
                        <span className="truncate text-xs">{l}</span>
                        <span className="whitespace-nowrap font-mono text-[10px] text-sand/35">{s} · {n}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : null}
            <ul className="min-h-0 min-w-0 flex-1 overflow-y-auto font-mono text-[11px]">
              {shown.slice(0, 1500).map((i) => {
                const active = selected?.src.kind === 'dir' && selected.src.path === i.ydd.path
                return (
                  <li key={i.ydd.path}>
                    <button type="button" onClick={() => pick(i)} title={`${i.pack}/${i.ydd.name}`} className={`flex h-7 w-full items-center gap-2 px-3 text-left ${active ? 'bg-sand/10 text-sand' : 'text-sand/65 hover:bg-sand/5 hover:text-sand'}`}>
                      <span className="shrink-0 whitespace-nowrap">{i.slot}_{pad3(i.drawable)}</span>
                      <span className="min-w-0 flex-1 truncate text-[10px] text-sand/30">{i.pack === i.gender ? 'base' : i.pack.replace(`${i.gender}_`, '')}</span>
                      <span className="shrink-0 text-sand/30">{i.ytds.length}t</span>
                    </button>
                  </li>
                )
              })}
              {loaded && items.length === 0 && !running ? (
                <li className="flex flex-col gap-2 px-3 py-4 font-sans text-xs text-sand/45">
                  {getGtaPath() ? 'Catálogo ainda não montado.' : 'Configure a pasta do GTA V no Início para carregar as roupas.'}
                  {getGtaPath() ? <button type="button" onClick={() => void index()} className="h-7 w-fit whitespace-nowrap border border-wine px-3 text-sand hover:bg-wine/30">Montar catálogo</button> : null}
                </li>
              ) : null}
            </ul>
          </div>
          <p className="truncate border-t border-sand/10 px-3 py-1 font-mono text-[10.5px] text-sand/35">{mine.length} peças {gender === 'mp_m_freemode_01' ? 'masculinas' : 'femininas'}</p>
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
        <span className="min-w-0 flex-1 truncate font-mono text-sand" title={selected?.name}>{selected?.name ?? 'Clique numa roupa da lista'}</span>
        {loading ? <span className="shrink-0 text-sand/40">carregando…</span> : null}
        <button type="button" disabled={!data.current.root || !selected?.slot} onClick={() => void sendToStudio()} className="h-7 shrink-0 whitespace-nowrap border border-sand/25 px-3 text-sand hover:border-wine disabled:opacity-30">Enviar ao Cloth Studio</button>
        <button type="button" disabled={!data.current.root} onClick={() => void exportPiece()} className="h-7 shrink-0 whitespace-nowrap border border-wine bg-wine px-3 text-sand hover:bg-[#99002a] disabled:opacity-30">Exportar</button>
      </div>
      <div ref={host} className="relative min-h-0 flex-1 bg-[#0b0b0b]" />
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
