import { useEffect, useMemo, useRef, useState } from 'react'
import { api, canExport } from '../../api'
import { zip } from '../../animator/export/zip'
import { btn } from '../../app/buttons'
import { CostTag } from '../../app/plan'
import { tr } from '../../i18n'
import { errorMessage } from '../../messages'
import { PageHeader } from '../../ui'
import { readInputs } from './input'
import { objMeshes, objMtlLibs, parseMtl, textureName } from './obj'
import { buildPlushPack, COMMAND, groupPlushFiles, plushProblems, type PlushItem } from './plushPack'
import { BONES, defaultAttach, PRESETS, type Attach, type Vec3 } from './plushScript'
import { PlushViewer } from './plushViewer'

const slug = (s: string) => s.toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9_]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 63)

/** Imagem (png/jpg/webp) → PNG de até 2048 px; sem imagem, um PNG liso da cor do material. */
async function toPng(bytes: Uint8Array | null, kd: [number, number, number]): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d')!
  if (bytes) {
    const img = await createImageBitmap(new Blob([bytes.slice().buffer as ArrayBuffer]))
    const s = Math.min(1, 2048 / Math.max(img.width, img.height))
    canvas.width = Math.max(1, Math.round(img.width * s)); canvas.height = Math.max(1, Math.round(img.height * s))
    g.drawImage(img, 0, 0, canvas.width, canvas.height)
  } else {
    canvas.width = canvas.height = 8
    g.fillStyle = `rgb(${kd.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255)).join(',')})`
    g.fillRect(0, 0, 8, 8)
  }
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
  if (!blob) throw new Error(tr('Não foi possível ler essa textura.'))
  return new Uint8Array(await blob.arrayBuffer())
}

/** Estúdio de pelúcias (PRO): .obj ou .ydr/.ytd, malhas, encaixe no manequim, animação e pack FiveM com script. */
export function PlushPackScreen() {
  const [name, setName] = useState('minhas_pelucias')
  const [command, setCommand] = useState('pelucia')
  const [items, setItems] = useState<PlushItem[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [notes, setNotes] = useState<string[]>([])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<PlushViewer | null>(null)
  const [size, setSize] = useState('')
  const check = useMemo(() => plushProblems(name, items), [name, items])
  const cur = items.find((i) => i.name === sel) ?? null
  const mtl = useMemo(() => (cur?.obj ? parseMtl(cur.obj.mtl) : new Map()), [cur?.obj])
  const meshes = useMemo(() => (cur?.obj ? objMeshes(cur.obj.text) : []), [cur?.obj?.text])

  useEffect(() => {
    if (!host.current) return
    const v = new PlushViewer(host.current)
    viewer.current = v
    void fetch(new URL('/models/mannequin_male.obj', window.location.href)).then((r) => (r.ok ? r.text() : '')).then((t) => { if (t) v.loadBody(t) }).catch(() => {})
    return () => { v.dispose(); viewer.current = null }
  }, [])
  useEffect(() => {
    const v = viewer.current
    if (!v) return
    if (cur?.obj) v.loadObj(cur.obj.text, cur.obj.skip, cur.obj.scale, cur.obj.images, (m) => mtl.get(m)?.map ?? null)
    else v.loadObj('', [], 1, new Map(), () => null)
    const s = v.size()
    setSize(s.lengthSq() ? `${s.x.toFixed(2)} × ${s.y.toFixed(2)} × ${s.z.toFixed(2)} m` : '')
  }, [cur?.obj, mtl])
  useEffect(() => { if (cur) viewer.current?.setAttach(cur.attach ?? defaultAttach()) }, [cur?.attach, cur])

  const patch = (f: (i: PlushItem) => PlushItem) => setItems((xs) => xs.map((i) => (i.name === sel ? f(i) : i)))
  const setAttach = (a: Partial<Attach>) => patch((i) => ({ ...i, attach: { ...(i.attach ?? defaultAttach()), ...a } }))

  const add = async (list: FileList | null) => {
    setMsg('')
    try {
      const files = (await readInputs(list)).flatMap((g) => [...g.entries].map(([n, data]) => ({ name: n, data })))
      const base = (n: string) => n.split(/[\\/]/).pop()!.toLowerCase()
      const dec = new TextDecoder()
      const mtls = new Map(files.filter((f) => /\.mtl$/i.test(f.name)).map((f) => [base(f.name), dec.decode(f.data)]))
      const images = new Map(files.filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name)).map((f) => [base(f.name), f.data]))
      const r = groupPlushFiles(files, items)
      const out: PlushItem[] = r.items.map((i) => ({ ...i, attach: i.attach ?? defaultAttach(), label: i.label ?? i.name }))
      for (const f of files.filter((x) => /\.obj$/i.test(x.name))) {
        const text = dec.decode(f.data)
        const n = slug(base(f.name))
        const libs = objMtlLibs(text)
        const mtl = (libs.length ? libs : [base(f.name).replace(/\.obj$/, '.mtl')]).map((l) => mtls.get(l) ?? '').join('\n')
        const item: PlushItem = { name: n, label: base(f.name).replace(/\.obj$/, ''), obj: { text, mtl, images, skip: [], scale: 1 }, attach: defaultAttach() }
        const k = out.findIndex((x) => x.name === n)
        if (k >= 0) out[k] = { ...out[k]!, ...item, ydr: undefined }
        else out.push(item)
        if (libs.length && !libs.some((l) => mtls.has(l))) r.warnings.push(`${base(f.name)}: ${tr('o .mtl citado não veio junto; as texturas ficam na cor lisa')}`)
      }
      setItems(out)
      setNotes(r.warnings)
      if (!sel && out[0]) setSel(out[0].name)
    } catch (e) { setMsg(errorMessage(e)) }
  }

  const save = async () => {
    if (check.errors.length || !COMMAND.test(command)) return
    if (!(await canExport('plush_pack'))) return
    setBusy(true)
    try {
      const ready: PlushItem[] = []
      const ytyps = new Map<string, Uint8Array>()
      for (const i of items) {
        let it = i
        if (i.obj) {
          setMsg(`${tr('Convertendo .obj de')} ${i.name}…`)
          const lib = parseMtl(i.obj.mtl)
          const used = [...new Set(objMeshes(i.obj.text).filter((m) => !i.obj!.skip.includes(m.name)).map((m) => m.material))]
          const textures: Record<string, string> = {}
          const pngs: Array<{ name: string; png: Uint8Array }> = []
          for (const m of used) {
            const t = textureName(i.name, m, used.length === 1)
            if (pngs.some((p) => p.name === t)) { textures[m] = t; continue }
            const mm = lib.get(m)
            textures[m] = t
            pngs.push({ name: t, png: await toPng(mm?.map ? i.obj.images.get(mm.map) ?? null : null, mm?.kd ?? [0.85, 0.8, 0.75]) })
          }
          const ytd = await api.buildYtd(pngs)
          const ydr = await api.cw.objYdr(i.obj.text, i.name, { textures, skip: i.obj.skip, yUp: true, scale: i.obj.scale })
          it = { ...i, ydr, ytd, obj: undefined }
        }
        setMsg(`${tr('Gerando .ytyp de')} ${i.name}…`)
        ytyps.set(i.name, await api.cw.ytyp(it.ydr!, i.name, !!it.ycd))
        ready.push(it)
      }
      setMsg(`${tr('Pack salvo em')} ${await api.saveExport(`${name}.zip`, zip(buildPlushPack(name, ready, ytyps, command)), 'plush_pack')}`)
    } catch (e) { setMsg(errorMessage(e)) } finally { setBusy(false) }
  }

  const has = (b?: unknown) => (b ? 'text-sand' : 'text-sand/25 line-through')
  const num = (v: number, on: (n: number) => void, step: number) => (
    <input type="number" step={step} value={Number.isFinite(v) ? v : 0} onChange={(e) => on(Number(e.target.value))}
      className="vl-cut-sm h-7 w-full min-w-0 border border-line bg-ink-900 px-1.5 font-mono text-[11px] text-sand outline-none focus:border-sand" />
  )
  const a = cur?.attach ?? defaultAttach()
  const vec = (k: 'pos' | 'rot', step: number) => (
    <div className="grid grid-cols-3 gap-1">{[0, 1, 2].map((ix) => <span key={ix}>{num(a[k][ix]!, (n) => { const v = [...a[k]] as Vec3; v[ix] = n; setAttach({ [k]: v, preset: a.preset }) }, step)}</span>)}</div>
  )

  return (
    <main className="flex h-full flex-col">
      <PageHeader title={tr('Pelúcias')} meta={tr('.obj ou .ydr/.ytd → encaixe, animação e pack FiveM com script')} />
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-64 shrink-0 flex-col gap-2 overflow-y-auto border-r border-sand/10 p-3 text-xs">
          <div className="flex gap-1.5">
            <label className={`${btn()} flex-1 cursor-pointer`}>{tr('Adicionar arquivos')}<input type="file" multiple accept=".obj,.mtl,.png,.jpg,.jpeg,.webp,.ydr,.ytd,.ycd,.zip" className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = '' }} /></label>
            <label className={`${btn()} cursor-pointer`}>{tr('Pasta')}<input type="file" multiple className="hidden" {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { void add(e.target.files); e.target.value = '' }} /></label>
          </div>
          {items.length ? items.map((i) => (
            <button key={i.name} type="button" onClick={() => setSel(i.name)} className={`flex items-center gap-1.5 border px-2 py-1.5 text-left ${i.name === sel ? 'border-sand/60 bg-sand/[0.06]' : 'border-sand/10 hover:border-sand/30'}`}>
              <span className="min-w-0 flex-1 truncate font-mono text-sand">{i.name}</span>
              {i.obj ? <span className="font-mono text-[10px] text-sand/55">.obj</span> : <><span className={`font-mono text-[10px] ${has(i.ydr)}`}>ydr</span><span className={`font-mono text-[10px] ${has(i.ytd)}`}>ytd</span></>}
              <span className={`font-mono text-[10px] ${has(i.ycd)}`}>ycd</span>
              <span role="button" tabIndex={0} aria-label={tr('Remover')} className="px-1 text-sand/55 hover:text-sand" onClick={(e) => { e.stopPropagation(); setItems((x) => x.filter((y) => y.name !== i.name)); if (sel === i.name) setSel(null) }}>×</span>
            </button>
          )) : <p className="text-sand/45">{tr('Adicione o .obj (com .mtl e imagens) ou .ydr + .ytd por pelúcia; .ycd é a animação própria do modelo (opcional). O nome do arquivo vira o nome do modelo no jogo.')}</p>}
          {notes.map((n, k) => <p key={k} className="text-sand/55">! {n}</p>)}
          <div className="mt-auto flex flex-col gap-2 border-t border-sand/10 pt-2">
            <label className="flex flex-col gap-1"><span className="text-sand/55">{tr('Nome do resource')}</span>
              <input value={name} onChange={(e) => setName(e.target.value.toLowerCase())} className="vl-cut-sm h-7 border border-line bg-ink-900 px-2 font-mono text-sand outline-none focus:border-sand" /></label>
            <label className="flex flex-col gap-1"><span className="text-sand/55">{tr('Comando no jogo')}</span>
              <input value={command} onChange={(e) => setCommand(e.target.value.toLowerCase())} aria-invalid={!COMMAND.test(command) || undefined} className="vl-cut-sm h-7 border border-line bg-ink-900 px-2 font-mono text-sand outline-none focus:border-sand" /></label>
            {items.length && check.errors.length ? <div role="alert" className="flex flex-col gap-1 text-sand">{check.errors.map((e, k) => <p key={k}>✕ {e}</p>)}</div> : null}
            {check.warnings.map((w, k) => <p key={k} className="text-sand/60">! {w}</p>)}
            <button type="button" className={`${btn('primary', 'lg')} w-full`} disabled={busy || !!check.errors.length || !COMMAND.test(command)} onClick={() => void save()}>
              {busy ? tr('Gerando…') : tr('Exportar pack (.zip)')}<CostTag action="plush_pack" />
            </button>
            {msg ? <p className="text-sand/75" role="status">{msg}</p> : null}
          </div>
        </aside>

        <div className="relative min-w-0 flex-1">
          <div ref={host} className="absolute inset-0" />
          <p className="pointer-events-none absolute bottom-2 left-3 right-3 text-[11px] text-sand/45">{tr('Prévia aproximada: manequim em pose A, sem a animação do jogo. Calibre o encaixe no jogo com o comando de ajuste.')}{size ? ` · ${size}` : ''}</p>
        </div>

        <aside className="flex w-72 shrink-0 flex-col gap-3 overflow-y-auto border-l border-sand/10 p-3 text-xs">
          {cur ? (
            <>
              <label className="flex flex-col gap-1"><span className="text-sand/55">{tr('Nome no inventário')}</span>
                <input value={cur.label ?? ''} onChange={(e) => patch((i) => ({ ...i, label: e.target.value.slice(0, 48) }))} className="vl-cut-sm h-7 border border-line bg-ink-900 px-2 text-sand outline-none focus:border-sand" /></label>
              {cur.obj ? (
                <div className="flex flex-col gap-1">
                  <span className="text-sand/55">{tr('Malhas do .obj')} ({meshes.length})</span>
                  {meshes.map((m, k) => (
                    <label key={`${m.name}:${m.material}:${k}`} className="flex items-center gap-2">
                      <input type="checkbox" checked={!cur.obj!.skip.includes(m.name)} onChange={(e) => patch((i) => ({ ...i, obj: { ...i.obj!, skip: e.target.checked ? i.obj!.skip.filter((x) => x !== m.name) : [...i.obj!.skip, m.name] } }))} />
                      <span className="min-w-0 flex-1 truncate font-mono text-sand">{m.name}</span>
                      <span className="truncate font-mono text-[10px] text-sand/45" title={m.material}>{m.material}{mtl.get(m.material)?.map ? '' : ' · ' + tr('sem imagem')}</span>
                      <span className="font-mono text-[10px] text-sand/45">{m.triangles}</span>
                    </label>
                  ))}
                  <label className="mt-1 flex items-center gap-2"><span className="text-sand/55">{tr('Escala do .obj')}</span>
                    {num(cur.obj.scale, (n) => patch((i) => ({ ...i, obj: { ...i.obj!, scale: n } })), 0.01)}</label>
                </div>
              ) : null}
              <div className="flex flex-col gap-1.5 border-t border-sand/10 pt-2">
                <span className="text-sand/55">{tr('Animação e encaixe')}</span>
                <select value={a.preset} onChange={(e) => { const p = PRESETS.find((x) => x.id === e.target.value); setAttach(p ? { preset: p.id, ...structuredClone(p.attach) } : { preset: 'custom' }) }}
                  className="vl-cut-sm h-7 border border-line bg-ink-900 px-1.5 text-sand outline-none">
                  {PRESETS.map((p) => <option key={p.id} value={p.id}>{tr(p.label)}</option>)}
                  <option value="custom">{tr('Personalizada')}</option>
                </select>
                <select value={a.bone} onChange={(e) => setAttach({ bone: Number(e.target.value) })} className="vl-cut-sm h-7 border border-line bg-ink-900 px-1.5 text-sand outline-none">
                  {BONES.map((b) => <option key={b.id} value={b.id}>{b.name} · {b.id}</option>)}
                </select>
                <input value={a.dict} placeholder={tr('dicionário (ex.: impexp_int-0)')} onChange={(e) => setAttach({ dict: e.target.value.trim(), preset: 'custom' })} className="vl-cut-sm h-7 border border-line bg-ink-900 px-2 font-mono text-sand outline-none focus:border-sand" />
                <input value={a.clip} placeholder={tr('clip')} onChange={(e) => setAttach({ clip: e.target.value.trim(), preset: 'custom' })} className="vl-cut-sm h-7 border border-line bg-ink-900 px-2 font-mono text-sand outline-none focus:border-sand" />
                <span className="text-sand/55">{tr('Posição (m)')}</span>{vec('pos', 0.005)}
                <span className="text-sand/55">{tr('Rotação (°)')}</span>{vec('rot', 1)}
                <p className="text-[11px] text-sand/40">{tr('Valores de partida. No jogo: /comando nome, depois /comando_ajuste (setas e PgUp/PgDn movem, Shift gira, Enter imprime a linha para o config.lua).')}</p>
              </div>
            </>
          ) : <p className="text-sand/45">{tr('Escolha uma pelúcia na lista.')}</p>}
        </aside>
      </div>
    </main>
  )
}
