// Meus arquivos (Cloud Vault): importar com nome e descrição, prévia 3D no card, Visualizar em 3D,
// restaurar para a ferramenta, baixar e excluir. Guardado neste PC (IndexedDB).
import { useEffect, useMemo, useRef, useState } from 'react'
import { btn, segGroup, segItem } from '../../app/buttons'
import { Icon } from '../../app/icons'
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
import { tr } from '../../i18n'

const CATS: Array<[VaultCategory | 'all', string]> = [['all', 'Tudo'], ['armas', 'Armas'], ['roupas', 'Roupas'], ['texturas', 'Texturas'], ['projetos', 'Projetos']]
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const field = 'h-8 w-full vl-cut-sm border border-sand/20 bg-ink-800 px-2 text-sm text-sand outline-none focus:border-sand'

function useThumbUrl(thumb?: Uint8Array) {
  const url = useMemo(() => (thumb ? URL.createObjectURL(new Blob([new Uint8Array(thumb)], { type: 'image/png' })) : null), [thumb])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return url
}

const ICON_BY_CAT: Record<string, string> = { armas: 'weapons', roupas: 'clothing', texturas: 'texture', projetos: 'meta' }

function Thumb({ item }: { item: VaultItem }) {
  const url = useThumbUrl(item.thumb)
  return (
    <div className="relative aspect-[16/9] w-full border-b border-sand/10 bg-vp">
      {url ? <img src={url} alt="" className="absolute inset-0 h-full w-full object-contain p-3" /> : (
        <span className="absolute inset-0 grid place-items-center text-sand/35"><Icon name={ICON_BY_CAT[item.category] ?? 'vault'} className="h-8 w-8" /></span>
      )}
      <span className="absolute left-2 top-2 inline-flex h-4 items-center whitespace-nowrap vl-cut-sm border border-sand/20 bg-ink-900 px-1.5 font-mono text-[10px] text-sand/75">.{item.type}</span>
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
      } catch { if (!cancelled) setError(tr('Não deu para gerar a prévia 3D (o arquivo é salvo mesmo assim).')) }
      if (!cancelled) setState('idle')
    })()
    return () => { cancelled = true }
  }, [file, type])

  const save = async () => {
    if (!title.trim()) return setError(tr('Dê um nome ao arquivo.'))
    if (!data.current) return
    setState('saving')
    try {
      await vault.add(file.name, data.current, category, { title: title.trim(), description: description.trim(), thumb: thumb ?? undefined })
      onSaved()
    } catch (e) { setError(errorMessage(e)); setState('idle') }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={tr('Importar arquivo')}>
      <div className="flex w-[min(520px,90%)] max-h-[90%] flex-col gap-3 overflow-y-auto rounded-none border border-sand/20 bg-ink-900 p-5 text-xs">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Importar para Meus arquivos')}</p>
        <div className="grid grid-cols-[9rem_1fr] gap-3">
          <div className="relative aspect-square border border-sand/10 bg-vp">
            {url ? <img src={url} alt="" className="absolute inset-0 h-full w-full object-contain p-2" /> : (
              <span className="absolute inset-0 grid place-items-center px-2 text-center text-[11px] text-sand/35">{state === 'thumb' ? tr('gerando prévia 3D…') : `.${type}`}</span>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <label className="flex flex-col gap-1 text-sand/55">{tr('Nome do arquivo *')}<input value={title} onChange={(e) => setTitle(e.target.value)} className={field} autoFocus /></label>
            <label className="flex flex-col gap-1 text-sand/55">{tr('Categoria')}<select value={category} onChange={(e) => setCategory(e.target.value as VaultCategory)} className={field}>
                {CATS.filter(([c]) => c !== 'all').map(([c, l]) => <option key={c} value={c}>{l}</option>)}
              </select>
            </label>
          </div>
        </div>
        <label className="flex flex-col gap-1 text-sand/55">{tr('Descrição (opcional)')}<textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={400} className="w-full resize-none vl-cut-sm border border-sand/20 bg-ink-800 px-2 py-1.5 text-sm text-sand outline-none focus:border-sand" />
        </label>
        <p className="truncate font-mono text-[10px] text-sand/35">{file.name} · {size(file.size)}</p>
        {error ? <p className="text-sand">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btn('ghost')}`}>{tr('Cancelar')}</button>
          <button type="button" onClick={() => void save()} disabled={state !== 'idle'} className={`${btn('primary')}`}>{state === 'saving' ? tr('Salvando…') : tr('Salvar')}</button>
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
      } catch { setError(tr('Não foi possível abrir este modelo.')) }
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
        <button type="button" onClick={() => setSpin((s) => !s)} aria-pressed={spin} className={`${btn(spin ? 'active' : 'secondary')}`}>{tr('Girar')}</button>
        <button type="button" onClick={() => viewer.current?.resetCamera()} className={btn()}>{tr('Resetar câmera')}</button>
        <button type="button" onClick={onClose} className={`${btn('accent')}`}>{tr('Fechar')}{' '}<kbd className="font-mono text-sand/35">{tr('Esc')}</kbd></button>
      </header>
      <div className="flex min-h-0 flex-1">
        <div ref={host} className="relative min-w-0 flex-1 bg-vp">
          {error ? <p className="absolute inset-0 grid place-items-center text-sm text-sand">{error}</p> : null}
        </div>
        <aside className="flex w-[clamp(14rem,22vw,18rem)] shrink-0 flex-col gap-2 overflow-y-auto border-l border-sand/10 bg-ink-900 p-3 text-xs">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Arquivo')}</p>
          <p className="break-words text-sm text-sand">{item.title ?? item.name}</p>
          {item.description ? <p className="whitespace-pre-wrap break-words text-sand/75">{item.description}</p> : <p className="text-sand/35">{tr('Sem descrição.')}</p>}
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-[11px] text-sand/55">
            <dt>arquivo</dt><dd className="truncate text-sand/75" title={item.name}>{item.name}</dd>
            <dt>tipo</dt><dd className="text-sand/75">.{item.type}</dd>
            <dt>tamanho</dt><dd className="text-sand/75">{size(item.size)}</dd>
            <dt>categoria</dt><dd className="text-sand/75">{item.category}</dd>
            <dt>data</dt><dd className="text-sand/75">{new Date(item.createdAt).toLocaleString('pt-BR')}</dd>
            {stats ? <><dt>malhas</dt><dd className="text-sand/75">{stats.meshes}</dd><dt>{tr('triângulos')}</dt><dd className="text-sand/75">{stats.tris.toLocaleString('pt-BR')}</dd></> : null}
          </dl>
          <p className="mt-auto text-[10px] text-sand/35">{tr('Arrastar gira · scroll zoom · botão do meio move')}</p>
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
    try { setMsg(`Salvo em ${await api.saveExport(`${i.name.replace(/\.[^.]+$/, '')}.zip`, i.type === 'zip' ? data : zip([{ path: i.name, data }]), 'raw')}`) } catch (e) { setMsg(errorMessage(e)) }
  }
  const restore = async (i: VaultItem) => {
    const data = await vault.get(i.id)
    if (!data) return
    if (i.type === 'vellum' || i.type === 'json') {
      try { projectStore.set(JSON.parse(new TextDecoder().decode(data)) as Project); onOpen('animator') } catch { setMsg(tr('Projeto inválido.')) }
      return
    }
    if (i.type === 'ydd') {
      const p = parseClothName(i.name)
      clothStore.update((c) => ({ ...c, pieces: [...c.pieces, { id: newId(), name: i.title ?? i.name.replace(/\.ydd$/i, ''), gender: p?.gender ?? 'mp_m_freemode_01', slot: p?.slot ?? 'jbib', ydd: { name: i.name, data }, textures: [], flags: 0 }] }))
      onOpen('clothing')
      return
    }
    setMsg(tr('Esse tipo não abre direto numa ferramenta. Use Baixar.'))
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
    <span className="flex min-w-0 items-center gap-1.5">
      <button type="button" className={`${btn('accent')} min-w-0 flex-1`} disabled={!isModel(i.type)} onClick={() => setViewing(i)}><Icon name="eye" className="h-3.5 w-3.5" />{tr('Visualizar')}</button>
      <button type="button" className={btn('secondary', 'icon')} title={tr('Restaurar na ferramenta')} aria-label={tr('Restaurar')} onClick={() => void restore(i)} disabled={!['vellum', 'json', 'ydd'].includes(i.type)}><Icon name="restore" className="h-3.5 w-3.5" /></button>
      <button type="button" className={btn('secondary', 'icon')} title={tr('Baixar')} aria-label={tr('Baixar')} onClick={() => void download(i)}><Icon name="download" className="h-3.5 w-3.5" /></button>
      <button type="button" className={confirm === i.id ? `${btn('primary')}` : btn('secondary', 'icon')} title={confirm === i.id ? tr('Clique de novo para excluir') : tr('Excluir')} aria-label={tr('Excluir')} onClick={() => void remove(i)} onBlur={() => setConfirm(null)}>{confirm === i.id ? tr('Confirmar') : <Icon name="trash" className="h-3.5 w-3.5" />}</button>
    </span>
  )

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-sand/10 px-6">
        <span className="whitespace-nowrap text-sm font-semibold text-sand">{tr('Meus arquivos')}</span>
        <span className="min-w-0 truncate font-mono text-[11px] tabular-nums text-sand/55">{tr('neste PC ·')}{' '}{items.length} {items.length === 1 ? 'item' : 'itens'} · {size(total)}</span>
        <label className={`${btn('primary')} ml-auto cursor-pointer`}>
          <Icon name="upload" className="h-3.5 w-3.5" />{tr('Importar arquivo')}<input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setImporting(f); e.target.value = '' }} />
        </label>
      </header>
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      <div className="flex h-11 shrink-0 items-center gap-2 overflow-hidden border-b border-sand/10 px-6 text-xs">
        <label className="flex h-7 w-60 min-w-[140px] shrink items-center gap-1.5 vl-cut-sm border border-sand/20 bg-ink-800 px-2 focus-within:border-sand">
          <Icon name="search" className="h-3.5 w-3.5 text-sand/35" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('Buscar por nome ou descrição…')} aria-label={tr('Buscar')} className="min-w-0 flex-1 bg-transparent text-sand outline-none placeholder:text-sand/35" />
        </label>
        <div className={segGroup} role="group" aria-label={tr('Categoria')}>
          {CATS.map(([c, l]) => <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)} className={segItem(cat === c)}>{l}</button>)}
        </div>
        <span className="min-w-0 flex-1" />
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label={tr('Ordenar')} className="h-7 shrink-0 vl-cut-sm border border-sand/20 bg-ink-800 px-2 text-sand">
          <option value="date">{tr('Mais recentes')}</option><option value="size">{tr('Maiores')}</option><option value="name">{tr('Nome')}</option>
        </select>
        <div className={segGroup} role="group" aria-label={tr('Exibição')}>
          <button type="button" aria-pressed={grid} title={tr('Grade')} aria-label={tr('Grade')} onClick={() => setGrid(true)} className={segItem(grid)}><Icon name="grid" className="h-3.5 w-3.5" /></button>
          <button type="button" aria-pressed={!grid} title={tr('Lista')} aria-label={tr('Lista')} onClick={() => setGrid(false)} className={segItem(!grid)}><Icon name="list" className="h-3.5 w-3.5" /></button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {shown.length === 0 ? <p className="text-xs text-sand/35">{tr('Nada aqui. Use “Importar arquivo” para guardar modelos (.glb, .obj, .fbx, .ydr, .ydd), skins .ytd, projetos ou packs exportados.')}</p> : null}
        {grid ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3 min-[1241px]:grid-cols-3">
            {shown.map((i) => (
              <div key={i.id} className="flex min-w-0 flex-col rounded-none border border-sand/10 bg-ink-900 transition-colors duration-150 hover:border-sand/30">
                <Thumb item={i} />
                <div className="flex min-w-0 flex-col gap-1 p-3">
                  <p className="truncate font-mono text-xs font-semibold text-sand" title={i.title ?? i.name}>{i.title ?? i.name}</p>
                  <p className="line-clamp-2 min-h-[2.6em] break-words text-[11px] leading-snug text-sand/55">{i.description || <span className="text-sand/35">{tr('Sem descrição')}</span>}</p>
                  <p className="truncate font-mono text-[10px] tabular-nums text-sand/35">{i.category} · .{i.type} · {size(i.size)}</p>
                  <div className="mt-1.5">{actions(i)}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <ul className="flex flex-col border border-sand/10">
            {shown.map((i) => (
              <li key={i.id} className="flex min-h-12 items-center gap-3 border-b border-sand/10 px-3 py-1.5 text-xs last:border-0 hover:bg-sand/[0.03]">
                <div className="w-14 shrink-0"><Thumb item={i} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sand">{i.title ?? i.name}</p>
                  <p className="truncate text-[11px] text-sand/55">{i.description || i.name}</p>
                </div>
                <span className="hidden w-16 shrink-0 text-right font-mono tabular-nums text-sand/35 md:block">{size(i.size)}</span>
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
