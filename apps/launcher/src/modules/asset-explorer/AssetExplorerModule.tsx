// VELLUM Explorer: catálogo visual das roupas nativas do GTA V (e dumps) + personagem 3D.
// Clique veste, Ctrl+clique combina. Leitura dos .rpf pelo sidecar (CodeWalker), uma peça por vez.
import { useCallback, useEffect, useRef, useState } from 'react'
import { StepHeader } from '../../ui'
import { Icon } from '../../app/icons'
import { btn } from '../../app/buttons'
import type * as THREE from 'three'
import { listen } from '@tauri-apps/api/event'
import { api, type CatalogEntry } from '../../api'
import { errorMessage } from '../../messages'
import { getGtaPath } from '../../app/environment'
import { toObj, uvPng } from '../../core/export/meshExport'
import { zip, type ZipEntry } from '../../animator/export/zip'
import { SLOT_LABEL, pad3, type Gender, type Slot } from '../clothing/names'
import { clothStore, newId } from '../clothing/store'
import { diffuseIndex, texturePng, ytdTextures, type TexInfo } from '../clothing/texture'
import { Gallery } from '../catalog/Gallery'
import { CharacterPreview, type Worn } from '../catalog/CharacterPreview'
import { resetBodyCache } from '../clothing/body'
import { tr } from '../../i18n'

type Progress = { step: string; done: number; total: number; found: number }
type Loaded = { item: CatalogEntry; ydd: Uint8Array; ytd?: Uint8Array; tex: number }

const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p

export function AssetExplorerModule() {
  const [progress, setProgress] = useState<Progress | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [version, setVersion] = useState(0)
  const [worn, setWorn] = useState<Loaded[]>([])
  const [texList, setTexList] = useState<TexInfo[]>([])
  const root = useRef<THREE.Object3D | null>(null)
  const autoTried = useRef(false)

  const current = worn[worn.length - 1] ?? null
  const gender = (current?.item.gender ?? 'mp_m_freemode_01') as Gender

  const scan = useCallback(async () => {
    const gta = getGtaPath()
    if (!gta) return setMsg(tr('Configure a pasta do GTA V na barra de status do Início.'))
    setRunning(true)
    setErrors([])
    setMsg(null)
    setProgress({ step: tr('Lendo as chaves do executável do GTA V'), done: 0, total: 1, found: 0 })
    const stop = await listen<Progress>('scan-progress', (e) => setProgress(e.payload)).catch(() => () => {})
    try {
      await api.explorer.loadKeys(gta)
      const report = await api.explorer.scanCatalog(gta)
      setErrors(report.errors)
      resetBodyCache()
      setMsg(report.found ? `${report.found.toLocaleString('pt-BR')} arquivos de roupa indexados em ${report.archives} archives.` : 'Nenhuma roupa freemode encontrada. Veja os erros abaixo.')
      setVersion((v) => v + 1)
    } catch (e) {
      setMsg(`Falhou: ${errorMessage(e)}`)
    } finally {
      stop()
      setProgress(null)
      setRunning(false)
    }
  }, [])

  // Primeira vez com GTA configurado e índice vazio: monta sozinho.
  useEffect(() => {
    if (autoTried.current) return
    autoTried.current = true
    void api.explorer.queryCatalog('', null, '', 0, 1).then((r) => { if (r.total === 0 && getGtaPath()) void scan() }).catch(() => {})
  }, [scan])

  const importDump = async () => {
    const dir = await api.explorer.pickFolder('Pasta de roupas (dump ou pack)').catch(() => null)
    if (!dir) return
    try {
      const n = await api.explorer.addDump(dir)
      setVersion((v) => v + 1)
      setMsg(`${n} arquivos de roupa adicionados de ${fileName(dir)}.`)
    } catch (e) { setMsg(errorMessage(e)) }
  }

  const pick = async (item: CatalogEntry, ctrl: boolean) => {
    try {
      const ydd = await api.explorer.readFile(item.ydd.path)
      const ytd = item.ytds[0] ? await api.explorer.readFile(item.ytds[0].path).catch(() => undefined) : undefined
      const next: Loaded = { item, ydd, ytd, tex: 0 }
      setWorn((w) => {
        if (!ctrl) return [next]
        // Ctrl: combina; mesma peça de novo tira; mesmo slot troca.
        if (w.some((x) => x.item.ydd.path === item.ydd.path)) return w.filter((x) => x.item.ydd.path !== item.ydd.path)
        return [...w.filter((x) => x.item.slot !== item.slot || x.item.gender !== item.gender), next]
      })
    } catch (e) { setMsg(errorMessage(e)) }
  }

  // Texturas da peça em foco.
  useEffect(() => {
    let cancelled = false
    setTexList([])
    if (current?.ytd) void ytdTextures(current.ytd).then((l) => { if (!cancelled) setTexList(l) })
    return () => { cancelled = true }
  }, [current?.ytd])

  const chooseVariation = async (i: number) => {
    if (!current) return
    const ref = current.item.ytds[i]
    if (!ref) return
    try {
      const ytd = await api.explorer.readFile(ref.path)
      setWorn((w) => w.map((x) => (x === current ? { ...x, ytd, tex: i } : x)))
    } catch (e) { setMsg(errorMessage(e)) }
  }

  const sendToStudio = async () => {
    if (!current) return
    try {
      const textures = await Promise.all(current.item.ytds.map(async (t) => ({ id: newId(), name: t.name, data: await api.explorer.readFile(t.path) })))
      const name = `${current.item.slot}_${pad3(current.item.drawable)}`
      clothStore.update((p) => ({ ...p, pieces: [...p.pieces, { id: newId(), name, gender: current.item.gender as Gender, slot: current.item.slot as Slot, ydd: { name: current.item.ydd.name, data: current.ydd }, textures, flags: 0 }] }))
      setMsg(`${name} foi para o Cloth Studio com ${textures.length} textura(s).`)
    } catch (e) { setMsg(errorMessage(e)) }
  }

  const exportPiece = async () => {
    const r = root.current
    if (!current || !r) return
    const base = current.item.ydd.name.replace(/\.(ydd|ydr)$/i, '')
    const { obj, mtl } = toObj(r, base)
    const entries: ZipEntry[] = [
      { path: `${base}/${current.item.ydd.name}`, data: current.ydd },
      { path: `${base}/${base}.obj`, data: obj },
      { path: `${base}/${base}.mtl`, data: mtl },
      { path: `${base}/${base}_uv.png`, data: await uvPng(r) },
    ]
    for (const t of current.item.ytds) entries.push({ path: `${base}/${t.name}`, data: await api.explorer.readFile(t.path) })
    if (current.ytd) {
      const png = await texturePng(current.ytd, diffuseIndex(texList), texList)
      if (png) entries.push({ path: `${base}/${base}_diff.png`, data: png })
    }
    try { setMsg(`Salvo em ${await api.saveExport(`${base}.zip`, zip(entries), 'raw')}`) } catch (e) { setMsg(errorMessage(e)) }
  }

  const wornForViewer: Worn[] = worn.map((w) => ({ id: w.item.ydd.path, slot: w.item.slot as Slot, ydd: w.ydd, ytd: w.ytd }))
  const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <span className="whitespace-nowrap text-[13px] font-semibold text-sand">{tr('VELLUM Explorer')}</span>
        <span className="hidden truncate font-mono text-[11px] text-sand/35 md:inline">{tr('roupas nativas do GTA V')}</span>
      </header>
      {progress ? (
        <div role="status" className="border-b border-sand/10 px-3 py-2 text-xs text-sand">
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1 truncate">{tr('Indexando')}{' '}{progress.step} ({Math.min(progress.done + 1, progress.total)}/{progress.total})</span>
            <span className="shrink-0 font-mono text-sand/55">{progress.found.toLocaleString('pt-BR')} {' '}{tr('arquivos de roupa')}</span>
          </div>
          <div className="mt-1.5 h-px w-full bg-sand/10"><div className="h-px bg-wine transition-[width]" style={{ width: `${pct}%` }} /></div>
        </div>
      ) : null}
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      {errors.length ? (
        <details className="border-b border-sand/10 px-3 py-1.5 text-xs text-sand">
          <summary className="cursor-pointer">{errors.length} {' '}{tr('archive(s) com erro')}</summary>
          <ul className="mt-1 max-h-32 overflow-y-auto font-mono text-[10px] text-sand/55">{errors.map((e) => <li key={e} className="break-all">{e}</li>)}</ul>
        </details>
      ) : null}
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[clamp(316px,23vw,440px)] shrink-0 flex-col border-r border-sand/10 bg-ink-900">
          <StepHeader n={1} right={<span className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/35">{tr('Galeria')}</span>}>{tr('Escolher peça')}</StepHeader>
          <Gallery version={version} activeKeys={new Set(worn.map((w) => w.item.ydd.path))} onPick={(i, ctrl) => void pick(i, ctrl)}
            footer={(
              <div className="flex flex-col gap-1.5 border-t border-sand/10 p-2">
                <p className="flex h-6 items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">
                  <span className="shrink-0">{tr('Personagem')}</span><span className="truncate normal-case tracking-normal text-sand/35"><kbd className="mr-1 inline-flex h-4 items-center vl-cut-sm border border-sand/20 px-1 font-mono text-[10px] text-sand/75">{tr('Ctrl')}</kbd>{tr('+ clique para combinar peças')}</span>
                </p>
                {worn.length ? (
                  <ul className="flex flex-wrap gap-1">
                    {worn.map((w) => (
                      <li key={w.item.ydd.path}>
                        <button type="button" onClick={() => setWorn((x) => x.filter((y) => y !== w))} title={tr('Tirar do personagem')}
                          className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap vl-cut-sm border border-sand/20 bg-ink-800 px-1.5 text-[11px] text-sand/75 hover:border-sand/[0.38] hover:text-sand">
                          {SLOT_LABEL[w.item.slot as Slot]} <span className="font-mono tabular-nums">#{pad3(w.item.drawable)}</span> <span aria-hidden="true" className="text-sand/35">×</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <button type="button" onClick={() => void scan()} disabled={running} className={`${btn('accent')} w-full`}>{tr('Biblioteca original do GTA V')}</button>
                <button type="button" onClick={() => void importDump()} disabled={running} className={`${btn()} w-full`}>{tr('Importar pasta de roupas')}</button>
              </div>
            )} />
        </aside>

        <CharacterPreview gender={gender} worn={wornForViewer} setMsg={setMsg} onPieceRoot={(r) => { root.current = r }} />

        <aside className="flex w-[clamp(260px,19vw,340px)] shrink-0 flex-col border-l border-sand/10 bg-ink-900 text-xs max-[1240px]:w-[260px]">
          <StepHeader n={3}>{tr('Peça')}</StepHeader>
          {current ? (
            <>
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                <div className="flex flex-col gap-2 p-3">
                  <p className="truncate font-mono text-sm font-semibold text-sand" title={current.item.ydd.name}>{current.item.ydd.name.replace(/\.ydd$/i, '')}</p>
                  <dl className="grid grid-cols-[minmax(72px,40%)_minmax(0,1fr)] gap-x-2 gap-y-1.5">
                    <dt className="text-sand/55">{tr('Código')}</dt><dd className="truncate font-mono tabular-nums text-sand">#{pad3(current.item.drawable)}</dd>
                    <dt className="text-sand/55">{tr('Categoria')}</dt><dd className="truncate text-sand">{SLOT_LABEL[current.item.slot as Slot]} [{current.item.slot}]</dd>
                    <dt className="text-sand/55">{tr('Gênero')}</dt><dd className="truncate text-sand">{current.item.gender === 'mp_m_freemode_01' ? tr('Masculino') : tr('Feminino')}</dd>
                    <dt className="text-sand/55">{tr('Pack')}</dt><dd className="truncate font-mono text-sand" title={current.item.pack}>{current.item.pack === current.item.gender ? 'base' : current.item.pack}</dd>
                  </dl>
                </div>
                <div className="flex h-7 shrink-0 items-center justify-between border-y border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">
                  <span>{tr('Variações (.ytd)')}</span><span className="tabular-nums">{current.item.ytds.length}</span>
                </div>
                <div className="flex flex-col gap-2 p-3">
                  {current.item.ytds.length ? (
                    <div className="flex flex-wrap gap-1">
                      {current.item.ytds.map((t, i) => (
                        <button key={t.path} type="button" title={t.name} aria-pressed={current.tex === i} onClick={() => void chooseVariation(i)}
                          className={`h-7 w-7 shrink-0 vl-cut-sm border font-mono text-xs uppercase transition-colors ${current.tex === i ? 'border-wine bg-wine text-sand' : 'border-sand/20 text-sand/75 hover:border-sand/[0.38] hover:text-sand'}`}>
                          {String.fromCharCode(65 + i)}
                        </button>
                      ))}
                    </div>
                  ) : <p className="text-sand/35">{tr('Sem .ytd para esta peça.')}</p>}
                  {texList[diffuseIndex(texList)] ? (
                    <div className="flex min-w-0 items-center gap-2 vl-cut-sm border border-sand/10 bg-ink-800 p-2">
                      <span aria-hidden="true" className="h-7 w-7 shrink-0 border border-sand/10 bg-vp" />
                      <div className="flex min-w-0 flex-col">
                        <span className="text-[10px] text-sand/55">{tr('Textura ativa ·')}{' '}{String.fromCharCode(65 + current.tex)}</span>
                        <span className="truncate font-mono text-[11px] tabular-nums text-sand" title={`${texList[diffuseIndex(texList)]!.name} · ${texList[diffuseIndex(texList)]!.width}×${texList[diffuseIndex(texList)]!.height} · ${texList[diffuseIndex(texList)]!.format}`}>{texList[diffuseIndex(texList)]!.name} · {texList[diffuseIndex(texList)]!.width}×{texList[diffuseIndex(texList)]!.height}</span>
                      </div>
                    </div>
                  ) : null}
                </div>
                <div className="flex h-7 shrink-0 items-center border-y border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Próximo passo')}</div>
                <div className="p-3">
                  <button type="button" onClick={() => void sendToStudio()} className={`${btn()} w-full`}>{tr('Enviar ao Cloth Studio')}</button>
                </div>
              </div>
              <div className="shrink-0 border-t border-sand/10 p-3">
                <button type="button" onClick={() => void exportPiece()} className={`${btn('primary', 'lg')} w-full`}><Icon name="download" className="h-3.5 w-3.5" />{tr('Exportar (.ydd/.ytd, .obj, UV)')}</button>
              </div>
            </>
          ) : <p className="p-3 text-sand/35">{tr('Clique numa roupa da galeria.')}</p>}
        </aside>
      </div>
    </div>
  )
}
