// Tatuagens › Criador de Tatuagens: manequim intacto, clique no corpo posiciona a imagem, ajustes
// de posição/escala/rotação/opacidade, e pacote FiveM (.ytd DXT5 por overlay + XML + configs).
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { api, canExport } from '../../api'
import { btn, segGroup, segItem } from '../../app/buttons'
import { CostTag } from '../../app/plan'
import { Icon } from '../../app/icons'
import { zip } from '../../animator/export/zip'
import { UserError, errorMessage } from '../../messages'
import { configs, collectionOf, fxmanifest, labelsLua, overlayName, overlaysXml, readme, shopTattooMeta, validResource, zoneProblem, ZONES, type Gender, type TattooShopEntry, type Zone } from './pack'
import { TattooViewer, type Hit, type View } from './viewer'
import { tr } from '../../i18n'

type Tattoo = {
  id: string
  file: string
  png: Uint8Array
  bitmap: ImageBitmap
  w: number
  h: number
  hit: Hit | null
  gender: Gender
  zone: Zone
  label: string
  x: number
  y: number
  size: number
  angle: number
  opacity: number
  flipH: boolean
  flipV: boolean
  price: number
}
const MAX = 32
const MAX_PX = 2048
const uid = () => Math.random().toString(36).slice(2, 10)
const sec = 'flex h-7 shrink-0 items-center justify-between border-b border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55'
const VIEWS: Array<[View, string]> = [['front', 'Frente'], ['back', 'Costas'], ['left', 'Esquerda'], ['right', 'Direita']]
const ZONE_VIEW: Record<Zone, View> = { ZONE_TORSO: 'front', ZONE_HEAD: 'front', ZONE_LEFT_ARM: 'left', ZONE_RIGHT_ARM: 'right', ZONE_LEFT_LEG: 'front', ZONE_RIGHT_LEG: 'front' }

/** Imagem → PNG RGBA quadrado em potência de 2 (até 2048), com alfa preservado. */
async function toPng(file: File): Promise<{ png: Uint8Array; bitmap: ImageBitmap; w: number; h: number }> {
  const src = await createImageBitmap(file, { premultiplyAlpha: 'none' })
  const fit = (n: number) => Math.min(MAX_PX, 2 ** Math.ceil(Math.log2(Math.max(16, n))))
  const w = fit(src.width), h = fit(src.height)
  const c = new OffscreenCanvas(w, h)
  c.getContext('2d')!.drawImage(src, 0, 0, w, h)
  const blob = await c.convertToBlob({ type: 'image/png' })
  const png = new Uint8Array(await blob.arrayBuffer())
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' })
  return { png, bitmap, w, h }
}

function Slider({ label, value, min, max, step, onChange, unit = '' }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; unit?: string }) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <label className="grid h-7 grid-cols-[minmax(72px,38%)_1fr_52px] items-center gap-2">
      <span className="truncate text-sand/55">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="vl-range" style={{ '--p': `${pct}%` } as unknown as CSSProperties} />
      <span className="text-right font-mono tabular-nums text-sand">{value.toFixed(step < 1 ? 2 : 0)}{unit}</span>
    </label>
  )
}

export function TattooModule() {
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<TattooViewer | null>(null)
  const [gender, setGender] = useState<Gender>('male')
  const [zone, setZone] = useState<Zone>('ZONE_TORSO')
  const [list, setList] = useState<Tattoo[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [resource, setResource] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const selRef = useRef<string | null>(null)
  selRef.current = sel

  useEffect(() => {
    if (!host.current) return
    const v = new TattooViewer(host.current)
    viewer.current = v
    v.onPick = (hit) => {
      const id = selRef.current
      if (!id) { setMsg(tr('Escolha uma imagem na lista antes de clicar no corpo.')); return }
      setList((l) => l.map((t) => (t.id === id ? { ...t, hit, x: 0, y: 0, zone: v.zoneOf(hit) as Zone } : t)))
    }
    return () => v.dispose()
  }, [])

  // Manequim intacto do gênero escolhido (public/models).
  useEffect(() => {
    let off = false
    setLoaded(false)
    void fetch(new URL(`/models/mannequin_${gender}.obj`, window.location.href)).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`mannequin_${gender}.obj não encontrado`)))).then((text) => {
      if (off) return
      viewer.current?.loadBody(text, 0xd6c7b2)
      setLoaded(true)
    }).catch((e) => setMsg(errorMessage(e)))
    return () => { off = true }
  }, [gender])

  // Decals sempre em sincronia com a lista (só as do gênero visível).
  useEffect(() => {
    const v = viewer.current
    if (!v || !loaded) return
    v.clearDecals()
    for (const t of list) if (t.hit && t.gender === gender) void v.place(t.id, t.bitmap, { ...t, hit: t.hit })
  }, [list, gender, loaded])

  const current = list.find((t) => t.id === sel) ?? null
  const set = (patch: Partial<Tattoo>) => setList((l) => l.map((t) => (t.id === sel ? { ...t, ...patch } : t)))
  /** Cópia do outro lado do corpo: ponto espelhado na superfície real, imagem invertida na horizontal, ângulo e X trocados. */
  const mirror = (t: Tattoo) => {
    const v = viewer.current
    if (!v || !t.hit) return
    if (list.length >= MAX) { setMsg(`Limite de ${MAX} tatuagens no pack.`); return }
    const hit = v.mirrorHit(t.hit)
    if (!hit) { setMsg(`${t.label}: não achei o mesmo ponto do outro lado do corpo. Posicione a cópia clicando no corpo.`); return }
    const copy: Tattoo = { ...t, id: uid(), hit, x: -t.x, angle: -t.angle, flipH: !t.flipH, zone: v.zoneOf(hit) as Zone, label: `${t.label} (espelho)` }
    setList((l) => [...l, copy])
    setSel(copy.id)
  }

  const add = async (files: FileList | null) => {
    if (!files) return
    const room = MAX - list.length
    const picked = [...files].filter((f) => /\.(png|webp|jpe?g)$/i.test(f.name)).slice(0, room)
    if (!picked.length) { setMsg(room <= 0 ? `Limite de ${MAX} imagens.` : 'Use .png, .webp ou .jpg.'); return }
    const items: Tattoo[] = []
    for (const f of picked) {
      try {
        const img = await toPng(f)
        items.push({ id: uid(), file: f.name, ...img, hit: null, gender, zone, label: f.name.replace(/\.[^.]+$/, ''), x: 0, y: 0, size: 0.15, angle: 0, opacity: 1, flipH: false, flipV: false, price: 0 })
      } catch (e) { setMsg(`${f.name}: ${errorMessage(e)}`) }
    }
    setList((l) => [...l, ...items])
    if (items[0]) setSel(items[0].id)
  }

  const generate = async () => {
    if (!(await canExport('tattoo'))) return
    const v = viewer.current
    if (!v) return
    if (!validResource(resource)) { setMsg(tr('Nome do resource: letras minúsculas, números e _ (começando por letra).')); return }
    const placed = list.filter((t) => t.hit)
    if (!placed.length) { setMsg(tr('Posicione ao menos uma tatuagem no corpo.')); return }
    setBusy(true)
    setMsg(null)
    try {
      const entries: TattooShopEntry[] = []
      const files: Array<{ path: string; data: Uint8Array }> = []
      const enc = new TextEncoder()
      let n = 0
      // UV medido no corpo de cada gênero: carrega o manequim certo antes de medir.
      for (const g of ['male', 'female'] as Gender[]) {
        const mine = placed.filter((t) => t.gender === g)
        if (!mine.length) continue
        if (g !== gender) {
          const text = await (await fetch(new URL(`/models/mannequin_${g}.obj`, window.location.href))).text()
          v.loadBody(text, 0xd6c7b2)
        }
        for (const t of mine) {
          const at = { ...t, hit: t.hit! }
          const problem = zoneProblem(t.zone, v.partOf(at))
          if (problem) throw new UserError(`${t.label}: ${problem}.`)
          const uv = v.uvOf(at, t.h / t.w)
          if (!uv) throw new UserError(`${t.label}: não foi possível medir o UV nesse ponto; clique de novo no corpo.`)
          const name = overlayName(resource, n++, g)
          entries.push({ name, label: t.label, zone: t.zone, gender: g, uv: uv.uv, scale: uv.scale, rotation: t.angle, price: t.price, back: v.isBack(at) })
          // .ytd com uma textura DXT5 (alfa preservado) de mesmo nome do overlay.
          files.push({ path: `${resource}/stream/${name}.ytd`, data: await api.buildYtd([{ name, png: t.png }]) })
        }
      }
      if (gender !== 'male' || placed.some((t) => t.gender !== gender)) {
        const text = await (await fetch(new URL(`/models/mannequin_${gender}.obj`, window.location.href))).text()
        v.loadBody(text, 0xd6c7b2)
        setList((l) => [...l])
      }
      files.push({ path: `${resource}/${collectionOf(resource)}.xml`, data: enc.encode(overlaysXml(entries, collectionOf(resource))) })
      files.push({ path: `${resource}/shop_tattoo.meta`, data: enc.encode(shopTattooMeta(entries, collectionOf(resource))) })
      files.push({ path: `${resource}/labels.lua`, data: enc.encode(labelsLua(entries, collectionOf(resource), resource)) })
      files.push({ path: `${resource}/fxmanifest.lua`, data: enc.encode(fxmanifest(resource)) })
      files.push({ path: `${resource}/LEIA-ME.txt`, data: enc.encode(readme(resource, entries)) })
      for (const c of configs(resource, entries)) files.push({ path: `${resource}/${c.path}`, data: enc.encode(c.text) })
      setMsg(`Tattoo pack salvo em ${await api.saveExport(`${resource}.zip`, zip(files), 'tattoo')}`)
    } catch (e) { setMsg(errorMessage(e)) } finally { setBusy(false) }
  }

  const inZip = validResource(resource)
    ? [`stream/ (${list.filter((t) => t.hit).length} .ytd DXT5)`, `${collectionOf(resource)}.xml`, 'shop_tattoo.meta', 'labels.lua', 'fxmanifest.lua', 'LEIA-ME.txt', 'config_qb.lua', 'config_esx.lua', 'config_rcore.lua', 'config_illenium.lua', 'config_addon.lua', 'config_tattoos.lua']
    : []

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-sand">{tr('Criador de Tatuagens')}</span>
        <span className="min-w-0 truncate font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('VELLUM ped decoration studio')}</span>
        <span className="inline-flex h-4 shrink-0 items-center vl-cut-sm border border-wine px-1.5 font-mono text-[10px] text-sand">{tr('PED')}</span>
      </header>
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      <div className="flex min-h-0 flex-1">
        <section className="flex min-w-[360px] flex-1 flex-col" aria-label={tr('Manequim')}>
          <div className="flex h-9 shrink-0 items-center gap-2 overflow-hidden border-b border-sand/10 bg-ink-800 px-2 text-xs">
            <div className={`${segGroup} max-[1440px]:hidden`} role="group" aria-label={tr('Zona')}>
              {ZONES.map(([z, l]) => <button key={z} type="button" aria-pressed={zone === z} onClick={() => { setZone(z); viewer.current?.view(ZONE_VIEW[z]) }} className={segItem(zone === z)}>{l}</button>)}
            </div>
            <select value={zone} onChange={(e) => { const z = e.target.value as Zone; setZone(z); viewer.current?.view(ZONE_VIEW[z]) }} aria-label={tr('Zona')} className="h-7 shrink-0 vl-cut-sm border border-sand/20 bg-ink-800 px-2 text-sand min-[1441px]:hidden">
              {ZONES.map(([z, l]) => <option key={z} value={z}>{l}</option>)}
            </select>
            <span className="min-w-0 flex-1" />
            <div className={segGroup} role="group" aria-label={tr('Gênero')}>
              {(['male', 'female'] as Gender[]).map((g) => <button key={g} type="button" aria-pressed={gender === g} onClick={() => setGender(g)} className={segItem(gender === g)}>{g === 'male' ? tr('Masculino') : tr('Feminino')}</button>)}
            </div>
            <div className={segGroup} role="group" aria-label={tr('Câmera')}>
              {VIEWS.map(([k, l]) => <button key={k} type="button" onClick={() => viewer.current?.view(k)} className={segItem(false)}>{l}</button>)}
            </div>
          </div>
          <div className="relative min-h-0 flex-1">
            <div ref={host} className="absolute inset-0 bg-vp" />
            <p className="pointer-events-none absolute bottom-3 left-3 font-mono text-[10px] text-sand/35">{tr('Selecione a imagem e clique no corpo · arraste gira · scroll zoom')}</p>
          </div>
        </section>

        <aside className="flex w-[clamp(280px,21vw,360px)] shrink-0 flex-col overflow-y-auto border-l border-sand/10 bg-ink-900 text-xs">
          <div className={sec}><span>{tr('Tattoo images')}</span><span className="tabular-nums">{list.length}/{MAX}</span></div>
          <div className="flex flex-col gap-2 p-3">
            <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void add(e.dataTransfer.files) }}
              className="flex cursor-pointer flex-col items-center gap-1 vl-cut-sm border border-dashed border-sand/20 px-3 py-4 text-center text-sand/55 hover:border-sand/[0.38]">
              <Icon name="upload" className="h-4 w-4" />
              <span>{tr('Solte ou escolha .png (transparente), .webp ou .jpg')}</span>
              <span className="font-mono text-[10px] text-sand/35">{tr('até')}{' '}{MAX_PX}{tr('px · vira potência de 2')}</span>
              <input type="file" multiple accept=".png,.webp,.jpg,.jpeg" className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = '' }} />
            </label>
            <ul className="flex flex-col">
              {list.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setSel(t.id)} className={`flex h-10 w-full items-center gap-2 px-1 text-left ${sel === t.id ? 'bg-wine/[0.18] shadow-[inset_2px_0_0_#FFFFFF]' : 'hover:bg-sand/5'}`}>
                    <TattooThumb png={t.png} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sand" title={t.file}>{t.label}</span>
                      <span className="truncate font-mono text-[10px] tabular-nums text-sand/35">{t.w}×{t.h} · {t.gender === 'male' ? 'M' : 'F'} · {t.hit ? ZONES.find(([z]) => z === t.zone)?.[1] : tr('sem posição')}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className={sec}><span>{tr('Placement')}</span></div>
          {current ? (
            <div className="flex flex-col gap-1 p-3">
              <label className="grid h-7 grid-cols-[minmax(72px,38%)_1fr] items-center gap-2"><span className="text-sand/55">{tr('Nome')}</span>
                <input value={current.label} onChange={(e) => set({ label: e.target.value })} className="h-7 min-w-0 vl-cut-sm border border-sand/20 bg-ink-800 px-2 text-sand outline-none focus:border-sand" /></label>
              <Slider label={tr('Posição X')} value={current.x} min={-0.2} max={0.2} step={0.005} onChange={(x) => set({ x })} unit=" m" />
              <Slider label={tr('Posição Y')} value={current.y} min={-0.2} max={0.2} step={0.005} onChange={(y) => set({ y })} unit=" m" />
              <Slider label={tr('Tamanho')} value={current.size} min={0.03} max={0.6} step={0.005} onChange={(size) => set({ size })} unit=" m" />
              <Slider label={tr('Ângulo')} value={current.angle} min={-180} max={180} step={1} onChange={(angle) => set({ angle })} unit="°" />
              <Slider label={tr('Opacidade')} value={Math.round(current.opacity * 100)} min={10} max={100} step={1} onChange={(o) => set({ opacity: o / 100 })} unit="%" />
              <div className="grid grid-cols-[minmax(72px,38%)_1fr] items-center gap-2"><span className="text-sand/55">{tr('Espelhar')}</span>
                <div className={segGroup}>
                  <button type="button" aria-pressed={current.flipH} onClick={() => set({ flipH: !current.flipH })} className={segItem(current.flipH)}>H</button>
                  <button type="button" aria-pressed={current.flipV} onClick={() => set({ flipV: !current.flipV })} className={segItem(current.flipV)}>V</button>
                </div></div>
              <label className="grid h-7 grid-cols-[minmax(72px,38%)_1fr] items-center gap-2"><span className="text-sand/55">{tr('Zona')}</span>
                <select value={current.zone} onChange={(e) => set({ zone: e.target.value as Zone })} className="h-7 min-w-0 vl-cut-sm border border-sand/20 bg-ink-800 px-2 font-mono text-[11px] text-sand">
                  {ZONES.map(([z]) => <option key={z} value={z}>{z}</option>)}
                </select></label>
              <label className="grid h-7 grid-cols-[minmax(72px,38%)_1fr] items-center gap-2"><span className="text-sand/55">{tr('Preço (config)')}</span>
                <input type="number" min={0} value={current.price} onChange={(e) => set({ price: Math.max(0, Number(e.target.value) || 0) })} className="h-7 min-w-0 vl-cut-sm border border-sand/20 bg-ink-800 px-2 text-right font-mono tabular-nums text-sand outline-none focus:border-sand" /></label>
              <p className="text-[11px] text-sand/35">{current.hit ? `Gênero ${current.gender === 'male' ? 'masculino' : 'feminino'} · clique no corpo de novo para mover.` : tr('Clique no corpo para posicionar.')}</p>
              <button type="button" className={btn()} disabled={!current.hit} title={tr('Cria a mesma tatuagem do outro lado do corpo (braço/perna esquerdo ↔ direito)')} onClick={() => mirror(current)}>{tr('Espelhar para o outro lado')}</button>
              <button type="button" className={btn()} onClick={() => { viewer.current?.remove(current.id); setList((l) => l.filter((t) => t.id !== current.id)); setSel(null) }}>{tr('Remover')}</button>
            </div>
          ) : <p className="p-3 text-sand/35">{tr('Escolha uma imagem da lista.')}</p>}

          <div className={sec}><span>{tr('Resource')}</span></div>
          <div className="flex flex-col gap-1 p-3">
            <input value={resource} onChange={(e) => setResource(e.target.value.toLowerCase())} placeholder="my_tattoos" aria-label={tr('Nome do resource')} aria-invalid={!!resource && !validResource(resource)}
              className={`h-7 vl-cut-sm border bg-ink-800 px-2 font-mono text-sand outline-none placeholder:text-sand/35 ${resource && !validResource(resource) ? 'border-wine-hover shadow-[inset_2px_0_0_#FFFFFF]' : 'border-sand/20 focus:border-sand'}`} />
            <p className="font-mono text-[10px] text-sand/35">{validResource(resource) ? `a collection será ${collectionOf(resource)}` : tr('letras minúsculas, números e _')}</p>
          </div>

          <div className={sec}><span>{tr('In the zip')}</span></div>
          <ul className="flex flex-col gap-0.5 p-3 font-mono text-[11px] text-sand/75">{inZip.length ? inZip.map((f) => <li key={f} className="truncate">{f}</li>) : <li className="text-sand/35">{tr('Defina o nome do resource.')}</li>}</ul>
          <div className="mt-auto border-t border-sand/10 p-3">
            <button type="button" className={`${btn('primary', 'lg')} w-full`} disabled={busy || !list.some((t) => t.hit)} onClick={() => void generate()}>{busy ? tr('Gerando…') : tr('Gerar tattoo pack')}<CostTag action="tattoo" /></button>
          </div>
        </aside>
      </div>
    </div>
  )
}

function TattooThumb({ png }: { png: Uint8Array }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const u = URL.createObjectURL(new Blob([new Uint8Array(png)], { type: 'image/png' }))
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [png])
  return <span className="h-8 w-8 shrink-0 border border-sand/10 bg-[repeating-conic-gradient(#1c1c1c_0_25%,#262626_0_50%)] bg-[length:8px_8px]">{url ? <img src={url} alt="" className="h-full w-full object-contain" /> : null}</span>
}
