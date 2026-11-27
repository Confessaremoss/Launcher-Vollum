// Cloud Vault: guardar, achar e restaurar projetos, presets, texturas, modelos e packs.
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { errorMessage } from '../../messages'
import { zip } from '../../animator/export/zip'
import { projectStore } from '../../animator/store'
import type { Project } from '../../animator/types'
import type { AppRoute } from '../../app/moduleRegistry'
import { clothStore, newId } from '../clothing/store'
import { parseClothName } from '../clothing/names'
import { vault, type VaultCategory, type VaultItem } from './vaultStore'

const CATS: Array<[VaultCategory | 'all', string]> = [['all', 'Tudo'], ['armas', 'Armas'], ['roupas', 'Roupas'], ['texturas', 'Texturas'], ['projetos', 'Projetos']]
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const btn = 'h-7 border border-sand/20 px-2.5 text-xs text-sand hover:border-wine disabled:opacity-30'

export function VaultModule({ onOpen }: { onOpen: (r: AppRoute) => void }) {
  const [items, setItems] = useState<VaultItem[]>([])
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<VaultCategory | 'all'>('all')
  const [sort, setSort] = useState<'date' | 'size' | 'name'>('date')
  const [grid, setGrid] = useState(false)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const reload = async () => { try { setItems(await vault.list()) } catch (e) { setMsg(errorMessage(e)) } }
  useEffect(() => { void reload() }, [])

  const upload = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) await vault.add(f.name, new Uint8Array(await f.arrayBuffer()))
    await reload()
  }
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
      clothStore.update((c) => ({ ...c, pieces: [...c.pieces, { id: newId(), name: i.name.replace(/\.ydd$/i, ''), gender: p?.gender ?? 'mp_m_freemode_01', slot: p?.slot ?? 'jbib', ydd: { name: i.name, data }, textures: [], flags: 0 }] }))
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

  const shown = items
    .filter((i) => (cat === 'all' || i.category === cat) && (!q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => (sort === 'size' ? b.size - a.size : sort === 'name' ? a.name.localeCompare(b.name) : b.createdAt.localeCompare(a.createdAt)))
  const total = items.reduce((n, i) => n + i.size, 0)

  const actions = (i: VaultItem) => (
    <span className="flex gap-1">
      <button type="button" className={btn} onClick={() => void restore(i)} disabled={!['vellum', 'json', 'ydd'].includes(i.type)}>Restaurar</button>
      <button type="button" className={btn} onClick={() => void download(i)}>Baixar</button>
      <button type="button" className={`${btn} ${confirm === i.id ? 'border-wine bg-wine' : ''}`} onClick={() => void remove(i)} onBlur={() => setConfirm(null)}>{confirm === i.id ? 'Confirmar' : 'Excluir'}</button>
    </span>
  )

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-sand/10 px-3">
        <span className="text-[13px] font-semibold text-sand">Cloud Vault</span>
        <span className="flex items-center gap-1.5 font-mono text-[11px] text-sand/45"><span aria-hidden="true" className="size-1.5 bg-sand/40" />neste PC · {items.length} itens · {size(total)}</span>
        <label className={`${btn} ml-auto inline-flex cursor-pointer items-center border-wine bg-wine hover:bg-[#99002a]`}>
          Upload
          <input type="file" multiple className="hidden" onChange={(e) => { void upload(e.target.files); e.target.value = '' }} />
        </label>
      </header>
      {msg ? <p role="status" className="flex border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75">{msg}<button type="button" className="ml-auto text-sand/40 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      <div className="flex flex-wrap items-center gap-1 border-b border-sand/10 px-3 py-2 text-xs">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" aria-label="Buscar no Vault" className="h-7 w-56 border border-sand/15 bg-black px-2 text-sand outline-none focus:border-wine" />
        {CATS.map(([c, l]) => (
          <button key={c} type="button" onClick={() => setCat(c)} className={`h-7 px-2.5 ${cat === c ? 'bg-wine text-sand' : 'text-sand/55 hover:text-sand'}`}>{l}</button>
        ))}
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Ordenar" className="ml-auto h-7 border border-sand/15 bg-black px-1 text-sand">
          <option value="date">Mais recentes</option><option value="size">Maiores</option><option value="name">Nome</option>
        </select>
        <button type="button" onClick={() => setGrid((g) => !g)} className={btn}>{grid ? 'Lista' : 'Grade'}</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {shown.length === 0 ? <p className="text-xs text-sand/40">Nada aqui. Use Upload para guardar projetos (.vellum, _projeto.zip), skins .ytd, modelos .obj/.glb ou packs exportados.</p> : null}
        {grid ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-px border border-sand/10 bg-sand/10">
            {shown.map((i) => (
              <div key={i.id} className="flex flex-col gap-2 bg-black p-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/40">{i.category} · .{i.type}</span>
                <span className="truncate font-mono text-xs text-sand">{i.name}</span>
                <span className="text-[11px] text-sand/40">{size(i.size)} · {new Date(i.createdAt).toLocaleDateString('pt-BR')}</span>
                {actions(i)}
              </div>
            ))}
          </div>
        ) : (
          <ul className="flex flex-col border border-sand/10">
            {shown.map((i) => (
              <li key={i.id} className="flex h-9 items-center gap-3 border-b border-sand/5 px-3 text-xs last:border-0 hover:bg-sand/[0.03]">
                <span className="w-16 font-mono text-[10px] uppercase text-sand/40">{i.category}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-sand">{i.name}</span>
                <span className="w-16 text-right text-sand/40">{size(i.size)}</span>
                <span className="w-20 text-sand/40">{new Date(i.createdAt).toLocaleDateString('pt-BR')}</span>
                {actions(i)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
