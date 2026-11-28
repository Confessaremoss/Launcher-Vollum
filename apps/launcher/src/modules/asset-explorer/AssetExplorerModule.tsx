// VELLUM Explorer: catálogo visual das roupas nativas do GTA V (e dumps) + personagem 3D.
// Clique veste, Ctrl+clique combina. Leitura dos .rpf pelo sidecar (CodeWalker), uma peça por vez.
import { useCallback, useEffect, useRef, useState } from 'react'
import type * as THREE from 'three'
import { listen } from '@tauri-apps/api/event'
import { api, type CatalogEntry } from '../../api'
import { errorMessage } from '../../messages'
import { getGtaPath } from '../../app/environment'
import { toObj, uvPng } from '../../core/export/meshExport'
import { zip, type ZipEntry } from '../../animator/export/zip'
import { SLOT_LABEL, pad3, type Gender, type Slot } from '../clothing/names'
import { clothStore, newId } from '../clothing/store'
import { texturePng, ytdTextures, type TexInfo } from '../clothing/texture'
import { Gallery } from '../catalog/Gallery'
import { CharacterPreview, type Worn } from '../catalog/CharacterPreview'
import { resetBodyCache } from '../clothing/body'

type Progress = { step: string; done: number; total: number; found: number }
type Loaded = { item: CatalogEntry; ydd: Uint8Array; ytd?: Uint8Array; tex: number }

const btn = 'h-8 w-full whitespace-nowrap border border-sand/20 px-2.5 text-xs text-sand hover:border-wine disabled:opacity-30'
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
    if (!gta) return setMsg('Configure a pasta do GTA V na barra de status do Início.')
    setRunning(true)
    setErrors([])
    setMsg(null)
    setProgress({ step: 'Lendo as chaves do executável do GTA V', done: 0, total: 1, found: 0 })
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
      const png = await texturePng(current.ytd, Math.max(0, texList.findIndex((t) => /diff/i.test(t.name))), texList)
      if (png) entries.push({ path: `${base}/${base}_diff.png`, data: png })
    }
    try { setMsg(`Salvo em ${await api.saveExport(`${base}.zip`, zip(entries))}`) } catch (e) { setMsg(errorMessage(e)) }
  }

  const wornForViewer: Worn[] = worn.map((w) => ({ id: w.item.ydd.path, slot: w.item.slot as Slot, ydd: w.ydd, ytd: w.ytd }))
  const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <span className="whitespace-nowrap text-[13px] font-semibold text-sand">VELLUM Explorer</span>
        <span className="hidden truncate font-mono text-[11px] text-sand/35 md:inline">roupas nativas do GTA V</span>
      </header>
      {progress ? (
        <div role="status" className="border-b border-sand/10 px-3 py-2 text-xs text-sand">
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1 truncate">Indexando {progress.step} ({Math.min(progress.done + 1, progress.total)}/{progress.total})</span>
            <span className="shrink-0 font-mono text-sand/55">{progress.found.toLocaleString('pt-BR')} arquivos de roupa</span>
          </div>
          <div className="mt-1.5 h-px w-full bg-sand/10"><div className="h-px bg-wine transition-[width]" style={{ width: `${pct}%` }} /></div>
        </div>
      ) : null}
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      {errors.length ? (
        <details className="border-b border-sand/10 px-3 py-1.5 text-xs text-champagne">
          <summary className="cursor-pointer">{errors.length} archive(s) com erro</summary>
          <ul className="mt-1 max-h-32 overflow-y-auto font-mono text-[10.5px] text-sand/55">{errors.map((e) => <li key={e} className="break-all">{e}</li>)}</ul>
        </details>
      ) : null}
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[clamp(18rem,30vw,24rem)] shrink-0 flex-col border-r border-sand/10 bg-ink-900">
          <p className="flex h-7 shrink-0 items-center whitespace-nowrap border-b border-sand/10 px-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-sand/55">1 · Escolher peça</p>
          <Gallery version={version} activeKeys={new Set(worn.map((w) => w.item.ydd.path))} onPick={(i, ctrl) => void pick(i, ctrl)}
            footer={(
              <div className="flex flex-col gap-1.5 border-t border-sand/10 p-2">
                <p className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">
                  <span>Personagem</span><span className="normal-case tracking-normal text-sand/35">Ctrl + clique para combinar peças</span>
                </p>
                {worn.length ? (
                  <ul className="flex flex-wrap gap-1">
                    {worn.map((w) => (
                      <li key={w.item.ydd.path}>
                        <button type="button" onClick={() => setWorn((x) => x.filter((y) => y !== w))} title="Tirar do personagem"
                          className="h-6 whitespace-nowrap border border-sand/10 px-1.5 font-mono text-[10.5px] text-sand/75 hover:border-wine hover:text-sand">
                          {w.item.slot}_{pad3(w.item.drawable)} ×
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <button type="button" onClick={() => void importDump()} disabled={running} className={btn}>Importar pasta de roupas</button>
                <button type="button" onClick={() => void scan()} disabled={running} className={`${btn} border-wine bg-wine font-medium hover:bg-wine-hover`}>Biblioteca original do GTA V</button>
              </div>
            )} />
        </aside>

        <CharacterPreview gender={gender} worn={wornForViewer} setMsg={setMsg} onPieceRoot={(r) => { root.current = r }} />

        <aside className="flex w-[clamp(13rem,20vw,16.25rem)] shrink-0 flex-col overflow-y-auto border-l border-sand/10 bg-ink-900 text-xs">
          <p className="flex h-7 shrink-0 items-center whitespace-nowrap border-b border-sand/10 px-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-sand/55">3 · Peça · Variações · Exportar</p>
          <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
          {current ? (
            <>
              <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-sand/55">Peça</p>
              <p className="truncate font-mono text-sm text-sand" title={current.item.ydd.name}>{current.item.slot}_{pad3(current.item.drawable)}</p>
              <p className="truncate text-sand/55">{SLOT_LABEL[current.item.slot as Slot]} · {current.item.gender === 'mp_m_freemode_01' ? 'Masculino' : 'Feminino'} · {current.item.pack === current.item.gender ? 'base' : current.item.pack}</p>
              <p className="mt-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-sand/55">Variações</p>
              <div className="grid grid-cols-6 gap-1">
                {current.item.ytds.map((t, i) => (
                  <button key={t.path} type="button" title={t.name} onClick={() => void chooseVariation(i)}
                    className={`h-7 border font-mono text-xs uppercase ${current.tex === i ? 'border-wine bg-wine text-sand' : 'border-sand/10 text-sand/75 hover:border-sand/[0.38]'}`}>
                    {String.fromCharCode(97 + i)}
                  </button>
                ))}
              </div>
              {texList[0] ? <p className="truncate font-mono text-[10.5px] text-sand/55" title={texList[0].name}>{texList[0].name} · {texList[0].width}×{texList[0].height} · {texList[0].format}</p> : null}
              <div className="mt-auto flex flex-col gap-1.5 pt-3">
                <button type="button" onClick={() => void sendToStudio()} className={btn}>Enviar ao Cloth Studio</button>
                <button type="button" onClick={() => void exportPiece()} className={`${btn} border-wine bg-wine hover:bg-wine-hover`}>Exportar (.ydd/.ytd, .obj, UV)</button>
              </div>
            </>
          ) : <p className="text-sand/35">Clique numa roupa da galeria.</p>}
          </div>
        </aside>
      </div>
    </div>
  )
}
