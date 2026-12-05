import { useMemo, useState } from 'react'
import { api, canExport } from '../../api'
import { zip } from '../../animator/export/zip'
import { btn } from '../../app/buttons'
import { CostTag } from '../../app/plan'
import { tr } from '../../i18n'
import { errorMessage } from '../../messages'
import { PageHeader, Panel } from '../../ui'
import { readInputs } from './input'
import { buildWeaponPack, findResources, PACK_NAME, type SourceResource } from './weaponPack'

/** Pack de armas (PRO): junta 1+ resources de arma num resource só. */
export function WeaponPackScreen() {
  const [name, setName] = useState('meu_pack_armas')
  const [sources, setSources] = useState<SourceResource[]>([])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const result = useMemo(() => (sources.length ? buildWeaponPack(name, sources) : null), [name, sources])

  const add = async (list: FileList | null) => {
    setMsg('')
    try {
      const found: SourceResource[] = []
      for (const g of await readInputs(list)) {
        const rs = findResources(g.label, g.entries)
        if (!rs.length) setMsg(`${g.label}: ${tr('nenhum fxmanifest.lua (não é um resource).')}`)
        found.push(...rs)
      }
      setSources((s) => [...s, ...found])
    } catch (e) { setMsg(errorMessage(e)) }
  }

  const save = async () => {
    if (!result || result.errors.length || !result.files.length) return
    if (!(await canExport('weapon_pack'))) return
    setBusy(true)
    try { setMsg(`${tr('Pack salvo em')} ${await api.saveExport(`${name}.zip`, zip(result.files), 'weapon_pack')}`) } catch (e) { setMsg(errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <main className="flex h-full flex-col overflow-y-auto">
      <PageHeader title={tr('Pack de armas')} meta={tr('1 ou mais resources de arma num resource só')} />
      <div className="flex max-w-4xl flex-col gap-4 p-6">
        <Panel title={tr('Resources')} right={
          <div className="flex gap-1.5">
            <label className={`${btn()} cursor-pointer`}>{tr('Adicionar .zip')}<input type="file" multiple accept=".zip" className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = '' }} /></label>
            <label className={`${btn()} cursor-pointer`}>{tr('Pasta')}<input type="file" multiple className="hidden" {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { void add(e.target.files); e.target.value = '' }} /></label>
          </div>
        }>
          <div className="flex flex-col gap-1 p-3 text-xs">
            {sources.length ? sources.map((s, i) => (
              <div key={`${s.name}:${i}`} className="flex items-center gap-2 border-b border-sand/10 py-1.5 last:border-0">
                <span className="min-w-0 flex-1 truncate font-mono text-sand">{s.name}</span>
                <span className="font-mono text-[11px] text-sand/45">{s.files.size} {tr('arquivos')}</span>
                <button type="button" className={btn('ghost', 'icon')} aria-label={tr('Remover')} onClick={() => setSources((x) => x.filter((_, k) => k !== i))}>×</button>
              </div>
            )) : <p className="text-sand/45">{tr('Adicione os .zip ou pastas das armas (exportadas pelo VELLUM ou de outros criadores). Cada fxmanifest.lua vira uma origem.')}</p>}
          </div>
        </Panel>

        <Panel title={tr('Pack')}>
          <div className="flex flex-col gap-3 p-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="text-sand/55">{tr('Nome do resource')}</span>
              <input value={name} onChange={(e) => setName(e.target.value.toLowerCase())} aria-invalid={!PACK_NAME.test(name) || undefined}
                className="vl-cut-sm h-8 border border-line bg-ink-900 px-2 font-mono text-sand outline-none focus:border-sand" />
            </label>
            {result ? (
              <>
                {result.errors.length ? (
                  <div role="alert" className="flex flex-col gap-1 border border-sand/40 bg-ink-800 p-2 text-sand">
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-sand/55">{tr('Bloqueado')}</span>
                    {result.errors.map((e, i) => <p key={i}>✕ {e}</p>)}
                  </div>
                ) : null}
                {result.warnings.length ? <div className="flex flex-col gap-1 text-sand/70">{result.warnings.map((w, i) => <p key={i}>! {w}</p>)}</div> : null}
                {result.deduped.length ? <p className="text-sand/45">{tr('Arquivos iguais em mais de uma origem (entram uma vez só):')} {result.deduped.length}</p> : null}
                <div>
                  <span className="text-sand/55">{tr('Armas')} ({result.weapons.length})</span>
                  <p className="mt-1 font-mono text-[11px] leading-relaxed text-sand">{result.weapons.join(' · ') || '—'}</p>
                </div>
              </>
            ) : null}
            <button type="button" className={`${btn('primary', 'lg')} w-full`} disabled={busy || !result || !!result.errors.length || !result.files.length} onClick={() => void save()}>
              {busy ? tr('Gerando…') : tr('Exportar pack (.zip)')}<CostTag action="weapon_pack" />
            </button>
            {msg ? <p className="text-sand/75" role="status">{msg}</p> : null}
            <p className="text-[11px] text-sand/35">{tr('Teste no servidor: puxar cada arma, recarregar, mirar, som do tiro e efeitos. Tire do server.cfg os resources originais que entraram no pack.')}</p>
          </div>
        </Panel>
      </div>
    </main>
  )
}
