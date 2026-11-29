// Carros › Texture Studio: texturas reais do .ytd, mapa UV real do .yft por slot desenhado sobre a
// textura, prévia 3D com a livery, troca de textura e exportação do .ytd e do template UV.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { api, canExport } from '../../api'
import { btn, segGroup, segItem } from '../../app/buttons'
import { Icon } from '../../app/icons'
import type { AppRoute } from '../../app/moduleRegistry'
import { errorMessage } from '../../messages'
import { StepHeader } from '../../ui'
import { editedYtd } from './packer'
import { vehicleStore } from './store'
import { VehicleViewer, diffuseSlot } from './viewer'
import { CostTag, ShieldToggle } from '../../app/plan'

type Show = 'both' | 'tex' | 'uv'
const LIVERY = /(_sign_\d|livery)/i

async function pngSize(png: Uint8Array): Promise<{ w: number; h: number; img: ImageBitmap }> {
  const img = await createImageBitmap(new Blob([new Uint8Array(png)], { type: 'image/png' }))
  return { w: img.width, h: img.height, img }
}

/** Desenha os triângulos UV (wireframe) em coordenadas de pixel. */
function drawUv(g: CanvasRenderingContext2D, uv: Float32Array, w: number, h: number, color: string, width: number) {
  g.strokeStyle = color
  g.lineWidth = width
  g.beginPath()
  for (let i = 0; i + 5 < uv.length; i += 6) {
    g.moveTo(uv[i]! * w, uv[i + 1]! * h)
    g.lineTo(uv[i + 2]! * w, uv[i + 3]! * h)
    g.lineTo(uv[i + 4]! * w, uv[i + 5]! * h)
    g.closePath()
  }
  g.stroke()
}

export function TextureStudio({ onOpen }: { onOpen: (r: AppRoute) => void }) {
  const vehicle = useSyncExternalStore(vehicleStore.subscribe, vehicleStore.get)
  const replaced = useSyncExternalStore(vehicleStore.subscribe, vehicleStore.replaced)
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<VehicleViewer | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [slot, setSlot] = useState<string | null>(null)
  const [show, setShow] = useState<Show>('both')
  const [zoom, setZoom] = useState(1)
  const [uv, setUv] = useState<Float32Array>(new Float32Array())
  // UV1 = canal de livery do GTA; UV0 = base (alguns mods usam).
  const [channel, setChannel] = useState<0 | 1>(1)
  const [hasUv1, setHasUv1] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [thumbs, setThumbs] = useState<Map<string, string>>(new Map())

  const textures = vehicle?.textures ?? []
  // Slots que alguma malha usa como difusa.
  const used = useMemo(() => new Set((vehicle?.parts ?? []).map((p) => diffuseSlot(p.textures)).filter(Boolean) as string[]), [vehicle])

  useEffect(() => {
    if (!host.current) return
    const v = new VehicleViewer(host.current)
    v.spin = true
    viewer.current = v
    return () => v.dispose()
  }, [])

  // Monta o carro na prévia e aplica as texturas (as trocadas pelo usuário por cima).
  useEffect(() => {
    const v = viewer.current
    if (!v || !vehicle) return
    let off = false
    void (async () => {
      await v.load(vehicle.glb)
      v.setMode('texture')
      const urls = new Map<string, string>()
      for (const t of vehicle.textures) {
        const png = vehicleStore.replaced().get(t.name.toLowerCase()) ?? (t.png ? await api.explorer.readFile(t.png).catch(() => null) : null)
        if (off || !png) continue
        await v.setSlotTexture(t.name, png)
        urls.set(t.name, URL.createObjectURL(new Blob([new Uint8Array(png)], { type: 'image/png' })))
      }
      if (!off) setThumbs((old) => { for (const u of old.values()) URL.revokeObjectURL(u); return urls })
      if (slot) { const h = v.hasUv1(slot); setHasUv1(h); setUv(v.uvTriangles(slot, h ? channel : 0)) }
    })()
    if (!slot && vehicle.textures.length) setSlot((vehicle.textures.find((t) => LIVERY.test(t.name)) ?? vehicle.textures.find((t) => used.has(t.name.toLowerCase())) ?? vehicle.textures[0]!).name)
    return () => { off = true }
  }, [vehicle]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const v = viewer.current
    if (!slot || !v) return
    const h = v.hasUv1(slot)
    setHasUv1(h)
    // Livery (_sign_, livery) começa no UV1 quando existe; o resto no UV0.
    const ch: 0 | 1 = h && channel === 1 ? 1 : 0
    setUv(v.uvTriangles(slot, ch))
  }, [slot, vehicle, channel])

  const current = textures.find((t) => t.name === slot)
  const replacedPng = slot ? replaced.get(slot.toLowerCase()) : undefined

  // Canvas: textura (com xadrez por baixo) + wireframe UV.
  useEffect(() => {
    const c = canvas.current
    if (!c || !current) return
    let off = false
    void (async () => {
      const png = replacedPng ?? (current.png ? await api.explorer.readFile(current.png).catch(() => null) : null)
      const w = current.width || 1024
      const h = current.height || 1024
      c.width = w
      c.height = h
      const g = c.getContext('2d')!
      const cell = Math.max(8, Math.round(w / 64))
      for (let y = 0; y < h; y += cell) for (let x = 0; x < w; x += cell) { g.fillStyle = ((x + y) / cell) % 2 ? '#1c1c1c' : '#262626'; g.fillRect(x, y, cell, cell) }
      if (png && show !== 'uv') {
        const { img } = await pngSize(png)
        if (off) return
        g.drawImage(img, 0, 0, w, h)
      }
      if (show !== 'tex') drawUv(g, uv, w, h, show === 'uv' ? '#ECD3B5' : 'rgba(236,211,181,0.85)', Math.max(1, w / 1024))
    })()
    return () => { off = true }
  }, [current, uv, show, replacedPng])

  const put = async (file: File | undefined) => {
    if (!file || !slot) return
    setBusy(true)
    setMsg(null)
    try {
      // Qualquer imagem que o WebView abre (png, jpg, webp) vira PNG no tamanho do slot.
      const bmp = await createImageBitmap(file)
      const c = document.createElement('canvas')
      c.width = current?.width || bmp.width
      c.height = current?.height || bmp.height
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
      if (!blob) throw new Error('Não foi possível ler a imagem.')
      const png = new Uint8Array(await blob.arrayBuffer())
      vehicleStore.replace(slot, png)
      await viewer.current?.setSlotTexture(slot, png)
      setMsg(`Textura de ${slot} trocada. Use "Exportar FiveM Safe" para gravar o .ytd.`)
    } catch (e) { setMsg(errorMessage(e)) } finally { setBusy(false) }
  }

  /** Template UV transparente 2048x2048 (ou maior, se a textura for maior) para editar no Photoshop. */
  const downloadUv = async () => {
    if (!(await canExport('texture'))) return
    if (!slot || !current) return
    const w = Math.max(2048, current.width || 0)
    const h = Math.max(2048, current.height || 0)
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    drawUv(c.getContext('2d')!, uv, w, h, '#000000', Math.max(1, w / 1024))
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    if (!blob) return
    try { setMsg(`UV map salvo em ${await api.saveExport(`${slot}_uv.png`, new Uint8Array(await blob.arrayBuffer()), 'texture')}`) } catch (e) { setMsg(errorMessage(e)) }
  }

  /** .ytd com só as texturas trocadas regravadas (BCn com mipmaps); as outras ficam com os bytes originais. */
  const exportYtd = async () => {
    if (!(await canExport('texture'))) return
    if (!vehicle) return
    if (!vehicle.ytd) { setMsg('Este veículo usa texturas embutidas no .yft; não há .ytd para gravar.'); return }
    if (!replaced.size) { setMsg('Nenhuma textura trocada ainda.'); return }
    setBusy(true)
    setMsg(null)
    try {
      const ytd = await editedYtd(vehicle, replaced)
      if (ytd) setMsg(`.ytd salvo em ${await api.saveExport(vehicle.ytd.name, ytd, 'texture')}`)
    } catch (e) { setMsg(errorMessage(e)) } finally { setBusy(false) }
  }

  if (!vehicle) {
    return (
      <div className="grid h-full place-items-center bg-ink">
        <div className="flex w-[min(420px,90%)] flex-col items-center gap-3 border border-dashed border-sand/20 bg-ink-900 p-6 text-center text-xs text-sand/55">
          <p className="text-sm font-semibold text-sand">Nenhum veículo aberto</p>
          <p>Carregue o .yft e o .ytd no Vehicle Editor. O Texture Studio usa o mesmo veículo.</p>
          <button type="button" className={btn('primary', 'lg')} onClick={() => onOpen('vehicle')}>Abrir Vehicle Editor</button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-sand">Texture Studio</span>
        <span className="min-w-0 truncate font-mono text-[11px] tabular-nums text-sand/55">{vehicle.ytd?.name ?? `${vehicle.yft.name} (texturas embutidas)`} · {textures.length} texturas</span>
      </header>
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[clamp(208px,14vw,288px)] shrink-0 flex-col border-r border-sand/10 bg-ink-900 text-xs">
          <StepHeader n={1} right={<span className="font-mono text-[10px] tabular-nums text-sand/35">{textures.length}</span>}>Texturas do YTD</StepHeader>
          <ul className="min-h-0 flex-1 overflow-y-auto py-1">
            {textures.length === 0 ? <li className="px-3 py-2 text-sand/35">Nenhuma textura encontrada.</li> : null}
            {textures.map((t) => (
              <li key={t.name}>
                <button type="button" onClick={() => setSlot(t.name)}
                  className={`flex min-h-[44px] w-full items-center gap-2 px-3 py-1.5 text-left ${slot === t.name ? 'bg-wine/[0.18] shadow-[inset_2px_0_0_#800020]' : 'hover:bg-sand/5'}`}>
                  <span className="relative h-8 w-8 shrink-0 overflow-hidden border border-sand/10 bg-vp">
                    {thumbs.get(t.name) ? <img src={thumbs.get(t.name)} alt="" className="h-full w-full object-cover" /> : null}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={`truncate font-mono text-[11px] ${LIVERY.test(t.name) ? 'text-sand' : 'text-sand/75'}`} title={t.name}>{t.name}</span>
                    <span className="truncate font-mono text-[10px] tabular-nums text-sand/35">{t.width}×{t.height} · {t.format}{used.has(t.name.toLowerCase()) ? ' · em uso' : ''}</span>
                  </span>
                  {LIVERY.test(t.name) ? <span className="inline-flex h-4 shrink-0 items-center rounded-[2px] border border-wine px-1 font-mono text-[10px] text-sand">LIVERY</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="flex min-w-[360px] flex-1 flex-col" aria-label="Textura e UV">
          <div className="flex h-9 shrink-0 items-center gap-2 overflow-hidden border-b border-sand/10 bg-ink-800 px-2 text-xs">
            <div className={segGroup} role="group" aria-label="Mostrar">
              {([['both', 'Textura + UV'], ['tex', 'Textura'], ['uv', 'UV']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} className={segItem(show === k)}>{l}</button>)}
            </div>
            <div className={segGroup} role="group" aria-label="Zoom">
              <button type="button" onClick={() => setZoom((z) => Math.max(0.25, z / 1.25))} className={segItem(false)} aria-label="Diminuir zoom">−</button>
              <span className="flex min-w-[52px] items-center justify-center font-mono text-xs tabular-nums text-sand">{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(8, z * 1.25))} className={segItem(false)} aria-label="Aumentar zoom">+</button>
            </div>
            <div className={segGroup} role="group" aria-label="Canal UV">
              <button type="button" aria-pressed={channel === 1 && hasUv1} disabled={!hasUv1} onClick={() => setChannel(1)} className={`${segItem(channel === 1 && hasUv1)} disabled:opacity-40`} title={hasUv1 ? 'TexCoord1: canal de livery' : 'Este slot não tem UV1'}>UV1 (Livery)</button>
              <button type="button" aria-pressed={channel === 0 || !hasUv1} onClick={() => setChannel(0)} className={segItem(channel === 0 || !hasUv1)}>UV0 (Base)</button>
            </div>
            <span className="min-w-0 flex-1" />
            <span className="font-mono text-[11px] tabular-nums text-sand/55">{uv.length / 6} triângulos UV</span>
          </div>
          <div className="min-h-0 flex-1 overflow-auto bg-vp p-4">
            {current ? (
              <canvas ref={canvas} className="mx-auto block border border-sand/10" style={{ width: `${Math.round(Math.min(current.width || 1024, 1024) * zoom)}px`, imageRendering: zoom > 2 ? 'pixelated' : 'auto' }} />
            ) : <p className="text-xs text-sand/35">Escolha uma textura à esquerda.</p>}
            {current && uv.length === 0 ? <p className="mt-2 text-center text-xs text-sand/55">Nenhuma malha do .yft usa {slot} como textura difusa.</p> : null}
          </div>
        </section>

        <aside className="flex w-[clamp(260px,19vw,340px)] shrink-0 flex-col border-l border-sand/10 bg-ink-900 text-xs max-[1240px]:w-[260px]">
          <div className="flex h-7 shrink-0 items-center border-b border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Preview 3D</div>
          <div ref={host} className="relative aspect-[4/3] w-full shrink-0 border-b border-sand/10 bg-vp" />
          <div className="flex h-7 shrink-0 items-center border-b border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Slot selecionado</div>
          <div className="flex flex-col gap-2 p-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-mono text-sm font-semibold text-sand" title={slot ?? ''}>{slot ?? '—'}</span>
              {slot && LIVERY.test(slot) ? <span className="inline-flex h-4 shrink-0 items-center rounded-[2px] border border-wine px-1 font-mono text-[10px] text-sand">LIVERY NATIVA</span> : null}
            </div>
            <label className={`${btn('primary')} w-full cursor-pointer ${!slot || busy ? 'pointer-events-none opacity-40' : ''}`}>
              <Icon name="upload" className="h-3.5 w-3.5" />Colocar textura
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void put(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <button type="button" className={`${btn('accent')} w-full`} disabled={!slot || uv.length === 0} onClick={() => void downloadUv()}><Icon name="download" className="h-3.5 w-3.5" />Baixar UVMap<CostTag action="texture" /></button>
          </div>
          <div className="flex h-7 shrink-0 items-center border-y border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">UVMap & export</div>
          <div className="flex flex-col gap-2 p-3">
            <ShieldToggle compact />
            <button type="button" className={`${btn()} w-full`} disabled={busy || !textures.length} onClick={() => void exportYtd()}>Exportar FiveM Safe (.ytd)<CostTag action="texture" /></button>
            <p className="text-[11px] leading-snug text-sand/35">Só as texturas trocadas são regravadas (DXT1/DXT5/BC7 conforme o alfa, com mipmaps). As outras saem com os bytes originais.</p>
          </div>
        </aside>
      </div>
    </div>
  )
}
