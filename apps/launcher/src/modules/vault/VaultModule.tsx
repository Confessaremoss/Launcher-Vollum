// Meus arquivos (Cloud Vault): importar com nome e descrição, prévia 3D no card, Visualizar em 3D,
// restaurar para a ferramenta, baixar e excluir. Guardado neste PC (IndexedDB).
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../api'
import { errorMessage } from '../../messages'
import { zip } from '../../animator/export/zip'
import { projectStore } from '../../animator/store'
import type { Project } from '../../animator/types'
import type { AppRoute } from '../../app/moduleRegistry'
import { MiniViewer } from '../../core/viewport/MiniViewer'
import { clothStore, newId } from '../clothing/store'
import { parseClothName } from '../clothing/names'
import { renderObjectThumb } from '../catalog/thumbs'
import { guessCategory, vault, type VaultCategory, type VaultItem } from './vaultStore'
import { isModel, loadModelObject } from './model3d'

const CATS: Array<[VaultCategory | 'all', string]> = [['all', 'Tudo'], ['armas', 'Armas'], ['roupas', 'Roupas'], ['texturas', 'Texturas'], ['projetos', 'Projetos']]
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const btn = 'h-7 shrink-0 whitespace-nowrap border border-sand/20 px-2.5 text-xs text-sand hover:border-wine disabled:opacity-30'
const field = 'h-8 w-full border border-sand/15 bg-black px-2 text-sm text-sand outline-none focus:border-wine'

function useThumbUrl(thumb?: Uint8Array) {
  const url = useMemo(() => (thumb ? URL.createObjectURL(new Blob([new Uint8Array(thumb)], { type: 'image/png' })) : null), [thumb])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return url
}

function Thumb({ item }: { item: VaultItem }) {
  const url = useThumbUrl(item.thumb)
  return (
    <div className="relative aspect-[4/3] w-full border border-sand/10 bg-[#0b0b0b]">
      {url ? <img src={url} alt="" className="absolute inset-0 h-full w-full object-contain p-2" /> : (
        <span className="absolute inset-0 grid place-items-center font-mono text-[11px] uppercase text-sand/30">.{item.type}</span>
      )}
    </div>
  )
}

/** Importar: escolhe o arquivo, dá nome e descrição, a prévia 3D é gerada na hora. */
function ImportDialog({ file, onClose, onSaved }: { file: File; onClose: () => void; onSaved: () => void }) {
  const type = file.name.split('.').pop()?.toLowerCase() ?? ''
  const [title, setTitle] = useState(file.name.replace(/\.[^.]+$/, ''))
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<VaultCategory>(guessCategory(file.name))
  const [thumb, setThumb] = useState<Uint8Array | null>(null)
  const [state, setState] = useState<'idle' | 'thumb' | 'saving'>(isModel(type) ? 'thumb' : 'idle')
  const [error, setError] = useState<string | null>(null)
  const data = useRef<Uint8Array | null>(null)
  const url = useThumbUrl(thumb ?? undefined)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      data.current = new Uint8Array(await file.arrayBuffer())
      if (!isModel(type)) return
      try {
        const obj = await loadModelObject(type, data.current)
        const png = await renderObjectThumb(obj)
        if (!cancelled) setThumb(png)
      } catch { if (!cancelled) setError('Não deu para gerar a prévia 3D (o arquivo é salvo mesmo assim).') }
      if (!cancelled) setState('idle')
    })()
    return () => { cancelled = true }
  }, [file, type])

  const save = async () => {
    if (!title.trim()) return setError('Dê um nome ao arquivo.')
    if (!data.current) return
    setState('saving')
    try {
      await vault.add(file.name, data.current, category, { title: title.trim(), description: description.trim(), thumb: thumb ?? undefined })
      onSaved()
    } catch (e) { setError(errorMessage(e)); setState('idle') }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-label="Importar arquivo">
      <div className="flex w-full max-w-lg flex-col gap-3 border border-sand/15 border-t-2 border-t-wine bg-[#070707] p-5 text-xs">
        <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-sand/45">Importar para Meus arquivos</p>
        <div className="grid grid-cols-[9rem_1fr] gap-3">
          <div className="relative aspect-square border border-sand/10 bg-[#0b0b0b]">
            {url ? <img src={url} alt="" className="absolute inset-0 h-full w-full object-contain p-2" /> : (
              <span className="absolute inset-0 grid place-items-center px-2 text-center text-[11px] text-sand/35">{state === 'thumb' ? 'gerando prévia 3D…' : `.${type}`}</span>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <label className="flex flex-col gap-1 text-sand/60">Nome do arquivo *<input value={title} onChange={(e) => setTitle(e.target.value)} className={field} autoFocus /></label>
            <label className="flex flex-col gap-1 text-sand/60">Categoria
              <select value={category} onChange={(e) => setCategory(e.target.value as VaultCategory)} className={field}>
                {CATS.filter(([c]) => c !== 'all').map(([c, l]) => <option key={c} value={c}>{l}</option>)}
              </select>
            </label>
          </div>
        </div>
        <label className="flex flex-col gap-1 text-sand/60">Descrição (opcional)
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={400} className="w-full resize-none border border-sand/15 bg-black px-2 py-1.5 text-sm text-sand outline-none focus:border-wine" />
        </label>
        <p className="truncate font-mono text-[10.5px] text-sand/40">{file.name} · {size(file.size)}</p>
        {error ? <p className="text-champagne">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btn} border-transparent text-sand/60`}>Cancelar</button>
          <button type="button" onClick={() => void save()} disabled={state !== 'idle'} className={`${btn} border-wine bg-wine hover:bg-[#99002a]`}>{state === 'saving' ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </div>
    </div>
  )
}

/** Visualizador 3D: órbita, zoom, resetar câmera, informações, nome e descrição. */
function Viewer({ item, onClose }: { item: VaultItem; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<MiniViewer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [spin, setSpin] = useState(false)
  const [stats, setStats] = useState<{ meshes: number; tris: number } | null>(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    if (!host.current) return
    const v = new MiniViewer(host.current)
    viewer.current = v
    void (async () => {
      try {
        const data = await vault.get(item.id)
        if (!data) throw new Error()
        const obj = await loadModelObject(item.type, data)
        let meshes = 0
        let tris = 0
        obj.traverse((o) => {
          const g = (o as import('three').Mesh).geometry
          if (!g) return
          meshes++
          tris += Math.floor((g.getIndex()?.count ?? g.getAttribute('position')?.count ?? 0) / 3)
        })
        setStats({ meshes, tris })
        v.loadObject(obj, item.type === 'glb' || item.type === 'gltf' || item.type === 'fbx' || item.type === 'obj')
      } catch { setError('Não foi possível abrir este modelo.') }
    })()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); v.dispose() }
  }, [item])
  useEffect(() => { if (viewer.current) viewer.current.autoRotate = spin }, [spin])

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={`Visualizar ${item.title ?? item.name}`}>
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-sand/10 px-3">
        <span className="min-w-0 flex-1 truncate text-sm text-sand">{item.title ?? item.name}</span>
        <button type="button" onClick={() => setSpin((s) => !s)} aria-pressed={spin} className={`${btn} ${spin ? 'border-wine bg-wine/40' : ''}`}>Girar</button>
        <button type="button" onClick={() => viewer.current?.resetCamera()} className={btn}>Resetar câmera</button>
        <button type="button" onClick={onClose} className={`${btn} border-wine`}>Fechar <kbd className="font-mono text-sand/40">Esc</kbd></button>
      </header>
      <div className="flex min-h-0 flex-1">
        <div ref={host} className="relative min-w-0 flex-1 bg-[#0b0b0b]">
          {error ? <p className="absolute inset-0 grid place-items-center text-sm text-champagne">{error}</p> : null}
        </div>
        <aside className="flex w-[clamp(14rem,22vw,18rem)] shrink-0 flex-col gap-2 overflow-y-auto border-l border-sand/10 bg-[#070707] p-3 text-xs">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-sand/45">Arquivo</p>
          <p className="break-words text-sm text-sand">{item.title ?? item.name}</p>
          {item.description ? <p className="whitespace-pre-wrap break-words text-sand/65">{item.description}</p> : <p className="text-sand/30">Sem descrição.</p>}
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-[11px] text-sand/55">
            <dt>arquivo</dt><dd className="truncate text-sand/80" title={item.name}>{item.name}</dd>
            <dt>tipo</dt><dd className="text-sand/80">.{item.type}</dd>
            <dt>tamanho</dt><dd className="text-sand/80">{size(item.size)}</dd>
            <dt>categoria</dt><dd className="text-sand/80">{item.category}</dd>
            <dt>data</dt><dd className="text-sand/80">{new Date(item.createdAt).toLocaleString('pt-BR')}</dd>
            {stats ? <><dt>malhas</dt><dd className="text-sand/80">{stats.meshes}</dd><dt>triângulos</dt><dd className="text-sand/80">{stats.tris.toLocaleString('pt-BR')}</dd></> : null}
          </dl>
          <p className="mt-auto text-[10.5px] text-sand/35">Arrastar gira · scroll zoom · botão do meio move</p>
        </aside>
      </div>
    </div>
  )
}

export function VaultModule({ onOpen }: { onOpen: (r: AppRoute) => void }) {
  const [items, setItems] = useState<VaultItem[]>([])
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<VaultCategory | 'all'>('all')
  const [sort, setSort] = useState<'date' | 'size' | 'name'>('date')
  const [grid, setGrid] = useState(true)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [importing, setImporting] = useState<File | null>(null)
  const [viewing, setViewing] = useState<VaultItem | null>(null)

  const reload = async () => { try { setItems(await vault.list()) } catch (e) { setMsg(errorMessage(e)) } }
  useEffect(() => { void reload() }, [])

  const download = async (i: VaultItem) => {
    const data = await vault.get(i.id)
    if (!data) return
    try { setMsg(`Salvo em ${await api.saveExport(`${i.name.replace(/\.[^.]+$/, '')}.zip`, i.type === 'zip' ? data : zip([{ path: i.name, data }]))}`) } catch (e) { setMsg(errorMessage(e)) }
  }
  const restore = async (i: VaultItem) => {
    const data = await vault.get(i.id)
    if (!data) return
    if (i.type === 'vellum' || i.type === 'json') {
      try { projectStore.set(JSON.parse(new TextDecoder().decode(data)) as Project); onOpen('animator') } catch { setMsg('Projeto inválido.') }
      return
    }
    if (i.type === 'ydd') {
      const p = parseClothName(i.name)
      clothStore.update((c) => ({ ...c, pieces: [...c.pieces, { id: newId(), name: i.title ?? i.name.replace(/\.ydd$/i, ''), gender: p?.gender ?? 'mp_m_freemode_01', slot: p?.slot ?? 'jbib', ydd: { name: i.name, data }, textures: [], flags: 0 }] }))
      onOpen('clothing')
      return
    }
    setMsg('Esse tipo não abre direto numa ferramenta. Use Baixar.')
  }
  const remove = async (i: VaultItem) => {
    if (confirm !== i.id) return setConfirm(i.id)
    await vault.remove(i.id)
    setConfirm(null)
    await reload()
  }

  const query = q.trim().toLowerCase()
  const shown = items
    .filter((i) => (cat === 'all' || i.category === cat) && (!query || `${i.title ?? ''} ${i.name} ${i.description ?? ''}`.toLowerCase().includes(query)))
    .sort((a, b) => (sort === 'size' ? b.size - a.size : sort === 'name' ? (a.title ?? a.name).localeCompare(b.title ?? b.name) : b.createdAt.localeCompare(a.createdAt)))
  const total = items.reduce((n, i) => n + i.size, 0)

  const actions = (i: VaultItem) => (
    <span className="flex flex-wrap gap-1">
      <button type="button" className={`${btn} border-wine bg-wine hover:bg-[#99002a]`} disabled={!isModel(i.type)} onClick={() => setViewing(i)}>Visualizar</button>
      <button type="button" className={btn} onClick={() => void restore(i)} disabled={!['vellum', 'json', 'ydd'].includes(i.type)}>Restaurar</button>
      <button type="button" className={btn} onClick={() => void download(i)}>Baixar</button>
      <button type="button" className={`${btn} ${confirm === i.id ? 'border-wine bg-wine' : ''}`} onClick={() => void remove(i)} onBlur={() => setConfirm(null)}>{confirm === i.id ? 'Confirmar' : 'Excluir'}</button>
    </span>
  )

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-sand/10 px-3">
        <span className="whitespace-nowrap text-[13px] font-semibold text-sand">Meus arquivos</span>
        <span className="flex min-w-0 items-center gap-1.5 truncate font-mono text-[11px] text-sand/45"><span aria-hidden="true" className="size-1.5 shrink-0 bg-sand/40" />neste PC · {items.length} itens · {size(total)}</span>
        <label className={`${btn} ml-auto inline-flex cursor-pointer items-center border-wine bg-wine hover:bg-[#99002a]`}>
          Importar arquivo
          <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setImporting(f); e.target.value = '' }} />
        </label>
      </header>
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/40 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      <div className="flex flex-wrap items-center gap-1 border-b border-sand/10 px-3 py-2 text-xs">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou descrição" aria-label="Buscar" className="h-7 w-56 max-w-full border border-sand/15 bg-black px-2 text-sand outline-none focus:border-wine" />
        {CATS.map(([c, l]) => (
          <button key={c} type="button" onClick={() => setCat(c)} className={`h-7 whitespace-nowrap px-2.5 ${cat === c ? 'bg-wine text-sand' : 'text-sand/55 hover:text-sand'}`}>{l}</button>
        ))}
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Ordenar" className="ml-auto h-7 border border-sand/15 bg-black px-1 text-sand">
          <option value="date">Mais recentes</option><option value="size">Maiores</option><option value="name">Nome</option>
        </select>
        <button type="button" onClick={() => setGrid((g) => !g)} className={btn}>{grid ? 'Lista' : 'Grade'}</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {shown.length === 0 ? <p className="text-xs text-sand/40">Nada aqui. Use “Importar arquivo” para guardar modelos (.glb, .obj, .fbx, .ydr, .ydd), skins .ytd, projetos ou packs exportados.</p> : null}
        {grid ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2">
            {shown.map((i) => (
              <div key={i.id} className="flex min-w-0 flex-col gap-2 border border-sand/10 bg-black p-2.5">
                <Thumb item={i} />
                <div className="min-w-0">
                  <p className="truncate text-sm text-sand" title={i.title ?? i.name}>{i.title ?? i.name}</p>
                  <p className="line-clamp-2 min-h-[2.4em] break-words text-[11px] text-sand/50">{i.description || <span className="text-sand/25">Sem descrição</span>}</p>
                  <p className="mt-1 truncate font-mono text-[10px] uppercase tracking-[0.1em] text-sand/35">{i.category} · .{i.type} · {size(i.size)}</p>
                </div>
                {actions(i)}
              </div>
            ))}
          </div>
        ) : (
          <ul className="flex flex-col border border-sand/10">
            {shown.map((i) => (
              <li key={i.id} className="flex min-h-12 items-center gap-3 border-b border-sand/5 px-3 py-1.5 text-xs last:border-0 hover:bg-sand/[0.03]">
                <div className="w-14 shrink-0"><Thumb item={i} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sand">{i.title ?? i.name}</p>
                  <p className="truncate text-[11px] text-sand/45">{i.description || i.name}</p>
                </div>
                <span className="hidden w-16 shrink-0 text-right text-sand/40 md:block">{size(i.size)}</span>
                {actions(i)}
              </li>
            ))}
          </ul>
        )}
      </div>
      {importing ? <ImportDialog file={importing} onClose={() => setImporting(null)} onSaved={() => { setImporting(null); void reload() }} /> : null}
      {viewing ? <Viewer item={viewing} onClose={() => setViewing(null)} /> : null}
    </div>
  )
}
