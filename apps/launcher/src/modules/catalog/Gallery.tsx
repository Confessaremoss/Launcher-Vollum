// Catálogo visual: filtros (categoria, gênero, busca), grade 4 colunas com miniatura 3D,
// código #000 e selo M/F, seções por gênero em "Todos" e paginação. Busca e páginas vêm do Rust.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, type CatalogEntry } from '../../api'
import { errorMessage } from '../../messages'
import { pad3, type Slot } from '../clothing/names'
import { clearThumbQueue, thumbnail } from './thumbs'
import { tr } from '../../i18n'

export const GALLERY_CATS: Array<[Slot | 'all', string]> = [
  ['all', 'Todos os itens'], ['jbib', 'Jaquetas [jbib]'], ['lowr', 'Calças [lowr]'], ['task', 'Coletes [task]'], ['berd', 'Máscaras [berd]'],
  ['teef', 'Acessórios [teef]'], ['feet', 'Calçados [feet]'], ['head', 'Cabeça [head]'], ['hair', 'Cabelos [hair]'], ['accs', 'Camisas internas [accs]'],
  ['hand', 'Mãos e bolsas [hand]'], ['decl', 'Decalques [decl]'], ['uppr', 'Braços [uppr]'],
  ['p_head', 'Chapéus [p_head]'], ['p_eyes', 'Óculos [p_eyes]'], ['p_ears', 'Brincos [p_ears]'], ['p_lwrist', 'Relógios [p_lwrist]'], ['p_rwrist', 'Pulseiras [p_rwrist]'],
]
const PAGE = 100
type GenderFilter = 'mp_m_freemode_01' | 'mp_f_freemode_01' | ''

/** Nome curto do pacote: Base, ou o DLC sem o prefixo do modelo (evita vários #000 sem contexto). */
export function packLabel(i: CatalogEntry): string {
  if (i.source === 'dump') return `dump · ${i.pack}`
  if (i.pack === i.gender) return 'Base'
  if (i.pack === `${i.gender}_p`) return 'Base · props'
  return i.pack.replace(`${i.gender}_`, '').replace(/^mp_[mf]_/, '') || i.pack
}

/** Grupos consecutivos por pacote, na ordem do catálogo. */
function byPack(list: CatalogEntry[]): Array<[string, CatalogEntry[]]> {
  const out: Array<[string, CatalogEntry[]]> = []
  for (const i of list) {
    const key = `${i.source}:${i.pack}`
    const last = out[out.length - 1]
    if (last && last[0] === key) last[1].push(i)
    else out.push([key, [i]])
  }
  return out
}

function Card({ item, active, onPick }: { item: CatalogEntry; active: boolean; onPick: (ctrl: boolean) => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const ref = useRef<HTMLButtonElement>(null)
  // Só pede a miniatura quando o card aparece na tela.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let stop: (() => void) | null = null
    const io = new IntersectionObserver((e) => {
      if (e.some((x) => x.isIntersecting) && !stop) stop = thumbnail(item, setUrl)
    }, { rootMargin: '120px' })
    io.observe(el)
    return () => { io.disconnect(); stop?.() }
  }, [item])
  const male = item.gender === 'mp_m_freemode_01'
  return (
    <button ref={ref} type="button" onClick={(e) => onPick(e.ctrlKey || e.metaKey)} title={`${packLabel(item)} · ${item.ydd.name}${item.ytds.length ? ` · ${item.ytds.length} textura(s)` : tr(' · sem .ytd (usa a textura embutida, se houver)')}`}
      className={`vl-cut-sm relative aspect-square min-w-0 border transition-colors duration-150 ${active ? 'border-sand/75 bg-ink-800' : 'border-line bg-vp hover:border-mute'}`}>
      {url ? <img src={url} alt="" className="absolute inset-0 h-full w-full object-contain p-1.5" draggable={false} /> : <span aria-hidden="true" className="absolute inset-0 m-auto h-px w-6 bg-sand/15" />}
      <span className="absolute right-1 top-1 inline-flex h-4 shrink-0 items-center whitespace-nowrap vl-cut-sm border border-sand/20 bg-ink-900 px-1 font-mono text-[10px] text-sand/75">{male ? 'M' : 'F'}</span>
      <span className={`absolute bottom-1 left-1 inline-flex h-4 shrink-0 items-center whitespace-nowrap vl-cut-sm px-1 font-mono text-[10px] tabular-nums ${active ? 'bg-wine text-sand' : 'bg-ink-900 text-sand'}`}>#{pad3(item.drawable)}</span>
      {active ? <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px bg-wine" /> : null}
    </button>
  )
}

export function Gallery({ activeKeys, onPick, footer, version = 0 }: {
  activeKeys: ReadonlySet<string>
  onPick: (item: CatalogEntry, ctrl: boolean) => void
  footer?: ReactNode
  version?: number
}) {
  const [cat, setCat] = useState<Slot | 'all'>('jbib')
  const [gender, setGender] = useState<GenderFilter>('mp_m_freemode_01')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [items, setItems] = useState<CatalogEntry[]>([])
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { const t = setTimeout(() => { setQuery(q.trim()); setPage(0) }, 250); return () => clearTimeout(t) }, [q])
  useEffect(() => {
    let cancelled = false
    clearThumbQueue()
    void api.explorer.queryCatalog(gender, cat === 'all' || query ? null : cat, query, page * PAGE, PAGE)
      .then((r) => { if (!cancelled) { setItems(r.items); setTotal(r.total); setError(null) } })
      .catch((e) => { if (!cancelled) setError(errorMessage(e)) })
    return () => { cancelled = true }
  }, [cat, gender, query, page, version])

  const pages = Math.max(1, Math.ceil(total / PAGE))
  const sections: Array<[string, CatalogEntry[]]> = gender
    ? [['', items]]
    : [['Masculinas', items.filter((i) => i.gender === 'mp_m_freemode_01')], ['Femininas', items.filter((i) => i.gender === 'mp_f_freemode_01')]]
  const select = 'h-8 min-w-0 vl-cut-sm border border-sand/20 bg-ink-800 px-1.5 text-xs text-sand outline-none focus:border-sand'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-[1fr_auto] gap-1.5 border-b border-sand/10 p-2">
        <select value={cat} onChange={(e) => { setCat(e.target.value as Slot | 'all'); setPage(0) }} aria-label={tr('Categoria')} className={select}>
          {GALLERY_CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select value={gender} onChange={(e) => { setGender(e.target.value as GenderFilter); setPage(0) }} aria-label={tr('Gênero')} className={select}>
          <option value="mp_m_freemode_01">{tr('Masculino')}</option>
          <option value="mp_f_freemode_01">{tr('Feminino')}</option>
          <option value="">{tr('Todos')}</option>
        </select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('Buscar (ex.: 014, beach)')} aria-label={tr('Buscar')}
          className="col-span-2 h-7 vl-cut-sm border border-sand/20 bg-ink-800 px-2 text-xs text-sand outline-none placeholder:text-sand/35 focus:border-sand" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {error ? <p className="text-xs text-sand">{error}</p> : null}
        {sections.map(([title, list]) => list.length ? (
          <div key={title || 'todas'} className="mb-3">
            {title ? <p className="mb-1.5 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55"><span className="h-px w-3 bg-sand/30" />{title}</p> : null}
            {byPack(list).map(([pack, items]) => (
              <div key={pack} className="mb-2">
                <p className="mb-1 flex h-5 items-center gap-1.5 font-mono text-[10px] text-sand/35" title={pack}>
                  <span className="inline-flex h-4 shrink-0 items-center whitespace-nowrap vl-cut-sm border border-sand/20 px-1 text-sand/75">{packLabel(items[0]!)}</span>
                  <span className="tabular-nums">{items.length}</span>
                </p>
                <div className="grid grid-cols-4 gap-1">
                  {items.map((i) => <Card key={i.ydd.path} item={i} active={activeKeys.has(i.ydd.path)} onPick={(ctrl) => onPick(i, ctrl)} />)}
                </div>
              </div>
            ))}
          </div>
        ) : null)}
        {!error && total === 0 ? <p className="px-1 py-4 text-xs text-sand/35">{tr('Nada aqui. Carregue a Biblioteca original do GTA V ou importe uma pasta de roupas.')}</p> : null}
      </div>
      <div className="flex h-9 shrink-0 items-center justify-between border-t border-sand/10 px-2 font-mono text-[11px] tabular-nums text-sand/55">
        <button type="button" disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="h-7 w-7 vl-cut-sm border border-sand/20 text-sand/75 hover:border-sand/[0.38] hover:text-sand disabled:opacity-40" aria-label={tr('Página anterior')}>‹</button>
        <span className="truncate whitespace-nowrap">{total.toLocaleString('pt-BR')} {' '}{tr('peças •')}{' '}{page + 1}/{pages}</span>
        <button type="button" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)} className="h-7 w-7 vl-cut-sm border border-sand/20 text-sand/75 hover:border-sand/[0.38] hover:text-sand disabled:opacity-40" aria-label={tr('Próxima página')}>›</button>
      </div>
      {footer}
    </div>
  )
}
