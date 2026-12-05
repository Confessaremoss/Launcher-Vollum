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
import { loadVehicle, vehicleStore, viewTexturePng } from './store'
import { ALL, VehicleViewer } from './viewer'
import { buildSlots, type Slot } from './textureSources'
import { CostTag, ShieldToggle } from '../../app/plan'
import { tr } from '../../i18n'

type Show = 'both' | 'tex' | 'uv'
type Channel = 'auto' | 0 | 1
/** Resolução do template UV: fixa ou a da própria textura. */
const RESOLUTIONS = [1024, 2048, 4096, 'tex'] as const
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
  // Auto = o canal que o shader usa para o slot (livery/DiffuseSampler2 = UV1, o resto = UV0).
  const [channel, setChannel] = useState<Channel>('auto')
  const [chans, setChans] = useState<{ uv0: boolean; uv1: boolean; meshes: number }>({ uv0: false, uv1: false, meshes: 0 })
  const [res, setRes] = useState<(typeof RESOLUTIONS)[number]>(2048)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [thumbs, setThumbs] = useState<Map<string, string>>(new Map())
  const [opening, setOpening] = useState<string | null>(null)
  const [openErr, setOpenErr] = useState<string | null>(null)

  // Todas as texturas do 3D (+hi, .ytd, outros .ytd, embutidas); só as do .ytd do carro são regravadas no export.
  const textures = vehicle?.view ?? []
  // Lista = texturas dos dicionários + nomes que os shaders pedem (mesmo sem imagem): o UV sempre aparece.
  const slots = useMemo<Slot[]>(() => vehicle ? buildSlots(vehicle.parts, vehicle.view) : [], [vehicle])
  const allUv = useMemo(() => (vehicle?.parts ?? []).length, [vehicle])
  const editable = useMemo(() => new Set((vehicle?.ytd ? vehicle.textures : []).map((t) => t.name.toLowerCase())), [vehicle])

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
      for (const t of vehicle.view) {
        const png = await viewTexturePng(vehicle, t)
        if (off) return
        if (!png) continue
        await v.setSlotTexture(t.name, png, v.needsAlpha(t.name) ? await viewTexturePng(vehicle, t, true) : null)
        urls.set(t.name, URL.createObjectURL(new Blob([new Uint8Array(png)], { type: 'image/png' })))
      }
      if (!off) setThumbs((old) => { for (const u of old.values()) URL.revokeObjectURL(u); return urls })
      if (slot) { setChans(v.uvChannels(slot)); setUv(v.uvTriangles(slot, channel)) }
    })()
    // Carro novo: o slot antigo não existe mais. Escolhe livery > textura em uso com imagem > todas as malhas.
    const list = buildSlots(vehicle.parts, vehicle.view)
    if (!slot || (slot !== ALL && !list.some((x) => x.name.toLowerCase() === slot.toLowerCase()))) {
      setSlot((list.find((x) => x.tex && LIVERY.test(x.name)) ?? list.find((x) => x.tex && x.meshes > 0) ?? null)?.name ?? ALL)
    }
    return () => { off = true }
  }, [vehicle]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const v = viewer.current
    if (!slot || !v) return
    const c = v.uvChannels(slot)
    setChans(c)
    const ch: Channel = channel === 1 && !c.uv1 ? 'auto' : channel
    const tris = v.uvTriangles(slot, ch)
    setUv(tris)
    console.info(`[VELLUM][uv] ${slot}: ${c.meshes} malha(s), canais ${[c.uv0 ? 'UV0' : '', c.uv1 ? 'UV1' : ''].filter(Boolean).join('+') || 'nenhum'}, ${tris.length / 6} triângulos (${ch === 'auto' ? 'auto' : `UV${ch}`})`)
  }, [slot, vehicle, channel])

  const currentSlot = slots.find((x) => x.name === slot) ?? null
  const current = currentSlot?.tex ?? undefined
  // Canvas: com textura usa o tamanho dela; sem imagem (ou "todas as malhas"), 1024x1024 só com o UV.
  const replacedPng = slot ? replaced.get(slot.toLowerCase()) : undefined

  // Canvas: textura (com xadrez por baixo) + wireframe UV.
  useEffect(() => {
    const c = canvas.current
    if (!c || !slot) return
    let off = false
    void (async () => {
      const png = replacedPng ?? (vehicle && current ? await viewTexturePng(vehicle, current) : null)
      const w = current?.width || 1024
      const h = current?.height || 1024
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
      if (show !== 'tex') drawUv(g, uv, w, h, show === 'uv' ? '#FFFFFF' : 'rgba(255,255,255,0.85)', Math.max(1, w / 1024))
    })()
    return () => { off = true }
  }, [slot, current, uv, show, replacedPng])

  const put = async (file: File | undefined) => {
    if (!file || !slot) return
    if (!editable.has(slot.toLowerCase())) { setMsg(`${slot} vem de ${current?.source ?? 'outro arquivo'}; só as texturas do .ytd do carro (${vehicle?.ytd?.name ?? 'sem .ytd'}) são regravadas no export.`); return }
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

  /** Por que não há UV para o slot: sem malha que use, ou malhas sem coordenada UV no canal. */
  const uvEmptyReason = () => {
    if (!slot) return tr('Escolha uma textura à esquerda.')
    if (!chans.meshes) return slot === ALL ? tr('O modelo não tem malhas legíveis.') : `Nenhuma malha do .yft usa ${slot} como difusa ou livery.`
    if (!chans.uv0 && !chans.uv1) return `As ${chans.meshes} malha(s) que usam ${slot === ALL ? 'o carro' : slot} não têm coordenadas UV no arquivo (TexCoord0/1 ausentes ou em formato não suportado).`
    if (channel === 1 && !chans.uv1) return tr('Estas malhas não têm UV1 (livery). Use Auto ou UV0.')
    return tr('Nenhum triângulo UV neste canal.')
  }

  /** Template UV transparente na resolução escolhida (ou na da textura), para editar no Photoshop. */
  const downloadUv = async () => {
    if (!(await canExport('texture'))) return
    if (!slot) return
    if (!uv.length) { setMsg(uvEmptyReason()); return }
    // Na resolução da textura, mantém a proporção dela (texturas 2048x1024 existem).
    const w = res === 'tex' ? current?.width || 2048 : res
    const h = res === 'tex' ? current?.height || 2048 : res
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    drawUv(c.getContext('2d')!, uv, w, h, '#000000', Math.max(1, Math.round(Math.max(w, h) / 1024)))
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    if (!blob) { setMsg(tr('O navegador não gerou o PNG do UV map.')); return }
    try { setMsg(`UV map ${w}×${h} salvo em ${await api.saveExport(`${slot === ALL ? vehicle?.name ?? 'veiculo' : slot}_uv_${w}x${h}.png`, new Uint8Array(await blob.arrayBuffer()), 'texture')}`) } catch (e) { setMsg(errorMessage(e)) }
  }

  /** .ytd com só as texturas trocadas regravadas (BCn com mipmaps); as outras ficam com os bytes originais. */
  const exportYtd = async () => {
    if (!(await canExport('texture'))) return
    if (!vehicle) return
    if (!vehicle.ytd) { setMsg(tr('Este veículo usa texturas embutidas no .yft; não há .ytd para gravar.')); return }
    if (!replaced.size) { setMsg(tr('Nenhuma textura trocada ainda.')); return }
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
          <p className="text-sm font-semibold text-sand">{tr('Nenhum veículo aberto')}</p>
          <p>{tr('Abra o carro aqui mesmo: .yft + .ytd (os .meta são opcionais) ou o .zip do addon. Ele fica aberto no Vehicle Editor também.')}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <label className={`${btn('primary', 'lg')} cursor-pointer ${opening ? 'pointer-events-none opacity-40' : ''}`}>
              {opening ? `Carregando: ${opening}` : tr('Abrir arquivos ou .zip')}
              <input type="file" multiple accept=".yft,.ytd,.meta,.zip" className="hidden" onChange={(e) => {
                const files = e.target.files ? [...e.target.files] : []
                e.target.value = ''
                if (!files.length) return
                setOpenErr(null)
                setOpening('lendo')
                void loadVehicle(files, (s) => setOpening(({ yft: 'modelo', ytd: 'texturas', preview: '3D' } as const)[s])).catch((err) => setOpenErr(errorMessage(err))).finally(() => setOpening(null))
              }} />
            </label>
            <button type="button" className={btn('secondary', 'lg')} onClick={() => onOpen('vehicle')}>{tr('Vehicle Editor')}</button>
          </div>
          {openErr ? <p role="alert" className="text-sand">{openErr}</p> : null}
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-sand/10 px-3">
        <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-sand">{tr('Texture Studio')}</span>
        <span className="min-w-0 truncate font-mono text-[11px] tabular-nums text-sand/55">{vehicle.ytd?.name ?? `${vehicle.yft.name} (texturas embutidas)`} · {textures.length} {' '}{tr('texturas ·')}{' '}{vehicle.texLog[vehicle.texLog.length - 1] ?? ''}</span>
      </header>
      {msg ? <p role="status" className="flex gap-3 border-b border-sand/10 px-3 py-1.5 text-xs text-sand/75"><span className="min-w-0 flex-1 break-words">{msg}</span><button type="button" className="shrink-0 text-sand/35 hover:text-sand" onClick={() => setMsg(null)}>fechar</button></p> : null}
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[clamp(208px,14vw,288px)] shrink-0 flex-col border-r border-sand/10 bg-ink-900 text-xs">
          <StepHeader n={1} right={<span className="font-mono text-[10px] tabular-nums text-sand/35">{textures.length}/{slots.length}</span>}>{tr('Texturas do carro')}</StepHeader>
          <ul className="min-h-0 flex-1 overflow-y-auto py-1">
            {/* Sempre disponível: UV do carro inteiro, mesmo sem nenhuma textura legível. */}
            <li>
              <button type="button" onClick={() => setSlot(ALL)}
                className={`flex min-h-[36px] w-full items-center gap-2 px-3 py-1.5 text-left ${slot === ALL ? 'bg-wine/[0.18] shadow-[inset_2px_0_0_#FFFFFF]' : 'hover:bg-sand/5'}`}>
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-sand">{tr('Todas as malhas (UV)')}</span>
                <span className="font-mono text-[10px] tabular-nums text-sand/35">{allUv}</span>
              </button>
            </li>
            {textures.length === 0 ? (
              <li className="mx-3 my-2 border border-sand/10 bg-ink-800 px-2 py-1.5 text-[11px] leading-snug text-sand/55">
                <p className="text-sand/75">{tr('Nenhuma imagem de textura foi lida.')}</p>
                {(vehicle.texLog ?? []).slice(0, 6).map((l, i) => <p key={i} className="mt-1 break-words font-mono text-[10px]">{l}</p>)}
                <p className="mt-1">{tr('O UV continua disponível acima e em cada nome que o shader pede.')}</p>
              </li>
            ) : null}
            {slots.map((x) => {
              const t = x.tex
              return (
                <li key={x.name}>
                  <button type="button" onClick={() => setSlot(x.name)}
                    className={`flex min-h-[44px] w-full items-center gap-2 px-3 py-1.5 text-left ${slot === x.name ? 'bg-wine/[0.18] shadow-[inset_2px_0_0_#FFFFFF]' : 'hover:bg-sand/5'}`}>
                    <span className="relative h-8 w-8 shrink-0 overflow-hidden border border-sand/10 bg-vp">
                      {thumbs.get(x.name) ? <img src={thumbs.get(x.name)} alt="" className="h-full w-full object-cover" /> : t ? null : <span aria-hidden="true" className="absolute inset-0 grid place-items-center font-mono text-[10px] text-sand/35">—</span>}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={`truncate font-mono text-[11px] ${LIVERY.test(x.name) ? 'text-sand' : t ? 'text-sand/75' : 'text-sand/45'}`} title={x.name}>{x.name}</span>
                      {t ? (
                        <span className="truncate font-mono text-[10px] tabular-nums text-sand/35" title={t.source}>{t.width}×{t.height} · {t.format}{x.meshes ? ` · ${x.meshes} malha(s)` : ''}{editable.has(x.name.toLowerCase()) ? '' : ` · ${t.source}`}{t.error ? ` · ${t.error}` : ''}</span>
                      ) : (
                        <span className="truncate font-mono text-[10px] tabular-nums text-sand/35" title={x.reason ?? ''}>{tr('sem imagem ·')}{' '}{x.meshes} {' '}{tr('malha(s) ·')}{' '}{x.reason}</span>
                      )}
                    </span>
                    {LIVERY.test(x.name) ? <span className="inline-flex h-4 shrink-0 items-center vl-cut-sm border border-wine px-1 font-mono text-[10px] text-sand">{tr('LIVERY')}</span> : null}
                  </button>
                </li>
              )
            })}
          </ul>
        </aside>

        <section className="flex min-w-[360px] flex-1 flex-col" aria-label={tr('Textura e UV')}>
          <div className="flex h-9 shrink-0 items-center gap-2 overflow-hidden border-b border-sand/10 bg-ink-800 px-2 text-xs">
            <div className={segGroup} role="group" aria-label={tr('Mostrar')}>
              {([['both', 'Textura + UV'], ['tex', 'Textura'], ['uv', 'UV']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} className={segItem(show === k)}>{l}</button>)}
            </div>
            <div className={segGroup} role="group" aria-label={tr('Zoom')}>
              <button type="button" onClick={() => setZoom((z) => Math.max(0.25, z / 1.25))} className={segItem(false)} aria-label={tr('Diminuir zoom')}>−</button>
              <span className="flex min-w-[52px] items-center justify-center font-mono text-xs tabular-nums text-sand">{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(8, z * 1.25))} className={segItem(false)} aria-label={tr('Aumentar zoom')}>+</button>
            </div>
            <div className={segGroup} role="group" aria-label={tr('Canal UV')}>
              <button type="button" aria-pressed={channel === 'auto'} onClick={() => setChannel('auto')} className={segItem(channel === 'auto')} title={tr('O canal que o shader usa: livery (DiffuseSampler2) no UV1, o resto no UV0')}>{tr('Auto')}</button>
              <button type="button" aria-pressed={channel === 1} disabled={!chans.uv1} onClick={() => setChannel(1)} className={`${segItem(channel === 1)} disabled:opacity-40`} title={chans.uv1 ? tr('TexCoord1: canal de livery') : tr('As malhas deste slot não têm UV1')}>{tr('UV1 (Livery)')}</button>
              <button type="button" aria-pressed={channel === 0} disabled={!chans.uv0} onClick={() => setChannel(0)} className={`${segItem(channel === 0)} disabled:opacity-40`}>{tr('UV0 (Base)')}</button>
            </div>
            <span className="min-w-0 flex-1" />
            <span className="font-mono text-[11px] tabular-nums text-sand/55">{chans.meshes} {' '}{tr('malha(s) ·')}{' '}{[chans.uv0 ? 'UV0' : '', chans.uv1 ? 'UV1' : ''].filter(Boolean).join('+') || 'sem UV'} · {uv.length / 6} {' '}{tr('triângulos')}</span>
          </div>
          <div className="min-h-0 flex-1 overflow-auto bg-vp p-4">
            {slot ? (
              <canvas ref={canvas} className="mx-auto block border border-sand/10" style={{ width: `${Math.round(Math.min(current?.width || 1024, 1024) * zoom)}px`, imageRendering: zoom > 2 ? 'pixelated' : 'auto' }} />
            ) : <p className="text-xs text-sand/35">{tr('Escolha uma textura à esquerda.')}</p>}
            {slot && !current && slot !== ALL ? <p className="mt-2 text-center text-xs text-sand/55">{tr('Sem imagem para')}{' '}{slot}: {currentSlot?.reason ?? tr('textura não encontrada')}. O UV abaixo é real.</p> : null}
            {slot && uv.length === 0 ? <p role="status" className="mt-2 text-center text-xs text-sand/75">{uvEmptyReason()}</p> : null}
          </div>
        </section>

        <aside className="flex w-[clamp(260px,19vw,340px)] shrink-0 flex-col border-l border-sand/10 bg-ink-900 text-xs max-[1240px]:w-[260px]">
          <div className="flex h-7 shrink-0 items-center border-b border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Preview 3D')}</div>
          <div ref={host} className="relative aspect-[4/3] w-full shrink-0 border-b border-sand/10 bg-vp" />
          <div className="flex h-7 shrink-0 items-center border-b border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Slot selecionado')}</div>
          <div className="flex flex-col gap-2 p-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-mono text-sm font-semibold text-sand" title={slot ?? ''}>{slot === ALL ? tr('Todas as malhas') : slot ?? '—'}</span>
              {slot && LIVERY.test(slot) ? <span className="inline-flex h-4 shrink-0 items-center vl-cut-sm border border-wine px-1 font-mono text-[10px] text-sand">{tr('LIVERY NATIVA')}</span> : null}
            </div>
            <label className={`${btn('primary')} w-full cursor-pointer ${!slot || slot === ALL || busy ? 'pointer-events-none opacity-40' : ''}`}>
              <Icon name="upload" className="h-3.5 w-3.5" />{tr('Colocar textura')}<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void put(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <div className={segGroup} role="group" aria-label={tr('Resolução do UV map')}>
              {RESOLUTIONS.map((r) => <button key={r} type="button" aria-pressed={res === r} onClick={() => setRes(r)} className={`${segItem(res === r)} flex-1 tabular-nums`}>{r === 'tex' ? `Textura${current ? ` ${current.width}×${current.height}` : ''}` : r}</button>)}
            </div>
            <button type="button" className={`${btn('accent')} w-full`} disabled={!slot || uv.length === 0} onClick={() => void downloadUv()}><Icon name="download" className="h-3.5 w-3.5" />{tr('Baixar UVMap')}<CostTag action="texture" /></button>
          </div>
          <div className="flex h-7 shrink-0 items-center border-y border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('UVMap & export')}</div>
          <div className="flex flex-col gap-2 p-3">
            <ShieldToggle compact />
            <button type="button" className={`${btn()} w-full`} disabled={busy || !textures.length} onClick={() => void exportYtd()}>{tr('Exportar FiveM Safe (.ytd)')}<CostTag action="texture" /></button>
            <p className="text-[11px] leading-snug text-sand/35">{tr('Só as texturas trocadas são regravadas (DXT1/DXT5/BC7 conforme o alfa, com mipmaps). As outras saem com os bytes originais.')}</p>
          </div>
        </aside>
      </div>
    </div>
  )
}
