import { useMemo, useState } from 'react'
import { api, canExport } from '../../api'
import { zip } from '../../animator/export/zip'
import { btn } from '../../app/buttons'
import { CostTag } from '../../app/plan'
import { tr } from '../../i18n'
import { errorMessage } from '../../messages'
import { PageHeader, Panel } from '../../ui'
import { readInputs } from './input'
import { buildPlushPack, groupPlushFiles, plushProblems, type PlushItem } from './plushPack'

/** Pack de pelúcias (PRO): .ydr + .ytd (+ .ycd) por pelúcia; o VELLUM gera o .ytyp e o fxmanifest. */
export function PlushPackScreen() {
  const [name, setName] = useState('minhas_pelucias')
  const [items, setItems] = useState<PlushItem[]>([])
  const [notes, setNotes] = useState<string[]>([])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const check = useMemo(() => plushProblems(name, items), [name, items])

  const add = async (list: FileList | null) => {
    setMsg('')
    try {
      const files = (await readInputs(list)).flatMap((g) => [...g.entries].map(([n, data]) => ({ name: n, data })))
      const r = groupPlushFiles(files, items)
      setItems(r.items)
      setNotes(r.warnings)
    } catch (e) { setMsg(errorMessage(e)) }
  }

  const save = async () => {
    if (check.errors.length) return
    if (!(await canExport('plush_pack'))) return
    setBusy(true)
    try {
      const ytyps = new Map<string, Uint8Array>()
      for (const i of items) {
        setMsg(`${tr('Gerando .ytyp de')} ${i.name}…`)
        ytyps.set(i.name, await api.cw.ytyp(i.ydr!, i.name, !!i.ycd))
      }
      setMsg(`${tr('Pack salvo em')} ${await api.saveExport(`${name}.zip`, zip(buildPlushPack(name, items, ytyps)), 'plush_pack')}`)
    } catch (e) { setMsg(errorMessage(e)) } finally { setBusy(false) }
  }

  const has = (b?: Uint8Array) => (b ? 'text-sand' : 'text-sand/25 line-through')
  return (
    <main className="flex h-full flex-col overflow-y-auto">
      <PageHeader title={tr('Pack de pelúcias')} meta={tr('Modelos .ydr + .ytd; o VELLUM gera o .ytyp')} />
      <div className="flex max-w-4xl flex-col gap-4 p-6">
        <Panel title={tr('Pelúcias')} right={
          <div className="flex gap-1.5">
            <label className={`${btn()} cursor-pointer`}>{tr('Adicionar arquivos')}<input type="file" multiple accept=".ydr,.ytd,.ycd,.zip" className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = '' }} /></label>
            <label className={`${btn()} cursor-pointer`}>{tr('Pasta')}<input type="file" multiple className="hidden" {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { void add(e.target.files); e.target.value = '' }} /></label>
          </div>
        }>
          <div className="flex flex-col gap-1 p-3 text-xs">
            {items.length ? items.map((i) => (
              <div key={i.name} className="flex items-center gap-2 border-b border-sand/10 py-1.5 last:border-0">
                <span className="min-w-0 flex-1 truncate font-mono text-sand">{i.name}</span>
                <span className={`font-mono text-[11px] ${has(i.ydr)}`}>.ydr</span>
                <span className={`font-mono text-[11px] ${has(i.ytd)}`}>.ytd</span>
                <span className={`font-mono text-[11px] ${has(i.ycd)}`}>.ycd</span>
                <button type="button" className={btn('ghost', 'icon')} aria-label={tr('Remover')} onClick={() => setItems((x) => x.filter((y) => y.name !== i.name))}>×</button>
              </div>
            )) : <p className="text-sand/45">{tr('Adicione .ydr, .ytd e .ycd (animação, opcional) com o mesmo nome por pelúcia, ou um .zip/pasta de pack. O nome do arquivo vira o nome do modelo no jogo.')}</p>}
            {notes.map((n, k) => <p key={k} className="text-sand/55">! {n}</p>)}
          </div>
        </Panel>

        <Panel title={tr('Pack')}>
          <div className="flex flex-col gap-3 p-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="text-sand/55">{tr('Nome do resource')}</span>
              <input value={name} onChange={(e) => setName(e.target.value.toLowerCase())}
                className="vl-cut-sm h-8 border border-line bg-ink-900 px-2 font-mono text-sand outline-none focus:border-sand" />
            </label>
            {items.length && check.errors.length ? (
              <div role="alert" className="flex flex-col gap-1 border border-sand/40 bg-ink-800 p-2 text-sand">{check.errors.map((e, k) => <p key={k}>✕ {e}</p>)}</div>
            ) : null}
            {check.warnings.map((w, k) => <p key={k} className="text-sand/70">! {w}</p>)}
            <button type="button" className={`${btn('primary', 'lg')} w-full`} disabled={busy || !!check.errors.length} onClick={() => void save()}>
              {busy ? tr('Gerando…') : tr('Exportar pack (.zip)')}<CostTag action="plush_pack" />
            </button>
            {msg ? <p className="text-sand/75" role="status">{msg}</p> : null}
            <p className="text-[11px] text-sand/35">{tr('Este resource só registra os modelos (como o pelucia_valorant). O script que dá ou spawna a pelúcia é outro resource e usa os nomes listados no LEIA-ME.')}</p>
          </div>
        </Panel>
      </div>
    </main>
  )
}
