import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { api, canExport } from '../../api'
import { zip } from '../../animator/export/zip'
import { btn } from '../../app/buttons'
import { CostTag } from '../../app/plan'
import { tr } from '../../i18n'
import { errorMessage, UserError } from '../../messages'
import { PageHeader } from '../../ui'
import { readInputs } from './input'
import { objMeshes, objMtlLibs, parseMtl, textureName, type MtlMaterial } from './obj'
import { buildPlushPack, COMMAND, groupPlushFiles, plushProblems, untouched, type ObjSource, type PlushItem } from './plushPack'
import { BONES, defaultAttach, PRESETS, type Attach, type Vec3 } from './plushScript'
import { PlushViewer, SHORTCUTS } from './plushViewer'
import { nameMeshes, sceneToObj } from './sceneExport'
import { flipsUv, loadScene, toPng } from './sceneLoad'
import { worldFrames } from './plushMath'
import { characterRig } from '../clothing/body'

const slug = (s: string) => s.toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9_]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 63)
const base = (n: string) => n.split(/[\\/]/).pop()!.toLowerCase()
/** Imagem enviada junto pelo nome (sem extensão também: FBX costuma citar .tga e o usuário manda .png). */
function findImage(images: ReadonlyMap<string, Uint8Array>, ref: string): Uint8Array | null {
  const want = base(ref)
  const stem = want.replace(/\.[^.]+$/, '')
  return images.get(want) ?? [...images.entries()].find(([k]) => k.replace(/\.[^.]+$/, '') === stem)?.[1] ?? null
}

/** Estúdio de pelúcias (PRO): importa, seleciona malhas, encaixa/pendura no manequim e exporta o pack com script. */
export function PlushPackScreen() {
  const [name, setName] = useState('minhas_pelucias')
  const [command, setCommand] = useState('pelucia')
  const [items, setItems] = useState<PlushItem[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [mesh, setMesh] = useState<string | null>(null)
  const [bone, setBone] = useState<string | null>(null)
  const [bones, setBones] = useState<string[]>([])
  const [skeleton, setSkeleton] = useState(true)
  const [notes, setNotes] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [size, setSize] = useState('')
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<PlushViewer | null>(null)
  const rigged = useRef(false)
  const [rig, setRig] = useState(false)
  const check = useMemo(() => plushProblems(name, items), [name, items])
  const cur = items.find((i) => i.name === sel) ?? null
  const selRef = useRef(sel)
  selRef.current = sel
  const mtl = useMemo(() => (cur?.obj && !cur.obj.scene ? parseMtl(cur.obj.mtl) : new Map<string, MtlMaterial>()), [cur?.obj])
  const meshes = useMemo(() => {
    if (!cur?.obj) return []
    if (!cur.obj.scene) return objMeshes(cur.obj.text)
    return nameMeshes(cur.obj.scene).map((m) => ({
      name: m.name,
      material: (Array.isArray(m.material) ? m.material[0] : m.material)?.name || ((m.userData?.textures as string[] | undefined)?.[0] ?? ''),
      triangles: Math.round((m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3),
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.obj?.text, cur?.obj?.scene])

  const patchSel = (f: (i: PlushItem) => PlushItem) => setItems((xs) => xs.map((i) => (i.name === selRef.current ? f(i) : i)))
  const patchObj = (f: (o: ObjSource) => ObjSource) => patchSel((i) => (i.obj ? { ...i, obj: f(i.obj) } : i))
  const setAttach = (a: Partial<Attach>) => patchSel((i) => ({ ...i, attach: { ...(i.attach ?? defaultAttach()), ...a } }))

  useEffect(() => {
    if (!host.current) return
    const v = new PlushViewer(host.current, {
      attach: (a) => setAttach(a),
      scale: (s) => patchObj((o) => ({ ...o, scale: s })),
      select: (m) => setMesh(m),
      hide: (m) => patchObj((o) => ({ ...o, skip: o.skip.includes(m) ? o.skip : [...o.skip, m] })),
      unhideAll: () => patchObj((o) => ({ ...o, skip: [] })),
      pivot: (p) => patchObj((o) => ({ ...o, pivot: p })),
      reset: (what) => patchSel((i) => {
        const a = i.attach ?? defaultAttach()
        const p = PRESETS.find((x) => x.id === a.preset)?.attach ?? defaultAttach()
        return { ...i, attach: { ...a, [what]: [...p[what]] as Vec3 } }
      }),
      status: (t) => setStatus(t),
    })
    viewer.current = v
    void fetch(new URL('/models/mannequin_male.obj', window.location.href)).then((r) => (r.ok ? r.text() : '')).then((t) => { if (t && !rigged.current) v.loadBody(t) }).catch(() => {})
    // Com o GTA configurado: corpo e esqueleto do personagem do jogo (prévia = conta do AttachEntityToEntity).
    void characterRig('mp_m_freemode_01').then(async (rig) => {
      if (!rig || viewer.current !== v) return
      await v.loadGameBody(rig.glbs)
      rigged.current = true
      v.setSkeleton(worldFrames(rig.bones))
      setRig(true)
    }).catch(() => {})
    return () => { v.dispose(); viewer.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Troca de pelúcia (ou de arquivo): modelo novo no viewport.
  useEffect(() => {
    const v = viewer.current
    if (!v) return
    if (cur?.obj?.scene) v.showScene(cur.obj.scene)
    else if (cur?.obj) v.showObj(cur.obj.text, cur.obj.images, (m) => mtl.get(m)?.map ?? null)
    else v.showScene(null)
    setBones(v.bones()); setBone(null); setMesh(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, cur?.obj?.text, cur?.obj?.scene])
  useEffect(() => {
    const v = viewer.current
    if (!v || !cur) return
    v.setSkip(cur.obj?.skip ?? [])
    v.setScale(cur.obj?.scale ?? 1)
    v.setPivot(cur.obj?.pivot ?? null)
    v.setAttach(cur.attach ?? defaultAttach())
    v.setSkeletonVisible(skeleton)
    const s = v.size()
    setSize(s.lengthSq() ? `${s.x.toFixed(2)} × ${s.y.toFixed(2)} × ${s.z.toFixed(2)} m` : '')
  }, [cur, skeleton])
  useEffect(() => { viewer.current?.select(mesh) }, [mesh])
  useEffect(() => { viewer.current?.showBone(bone) }, [bone])

  const add = async (list: FileList | null) => {
    setMsg('')
    try {
      const files = (await readInputs(list)).flatMap((g) => [...g.entries].map(([n, data]) => ({ name: n, data })))
      const dec = new TextDecoder()
      const mtls = new Map(files.filter((f) => /\.mtl$/i.test(f.name)).map((f) => [base(f.name), dec.decode(f.data)]))
      const images = new Map(files.filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name)).map((f) => [base(f.name), f.data]))
      const r = groupPlushFiles(files.filter((f) => !/\.ydr$/i.test(f.name)), items)
      const out: PlushItem[] = r.items.map((i) => ({ ...i, attach: i.attach ?? defaultAttach(), label: i.label ?? i.name }))
      const put = (item: PlushItem) => {
        const k = out.findIndex((x) => x.name === item.name)
        if (k >= 0) out[k] = { ...out[k]!, ...item }
        else out.push(item)
      }
      for (const f of files) {
        const b = base(f.name)
        const n = slug(b)
        if (/\.obj$/i.test(b)) {
          const text = dec.decode(f.data)
          const libs = objMtlLibs(text)
          const mt = (libs.length ? libs : [b.replace(/\.obj$/, '.mtl')]).map((l) => mtls.get(l) ?? '').join('\n')
          if (libs.length && !libs.some((l) => mtls.has(l))) r.warnings.push(`${b}: ${tr('o .mtl citado não veio junto; as texturas ficam na cor lisa')}`)
          put({ name: n, label: b.replace(/\.obj$/, ''), obj: { text, mtl: mt, images, skip: [], scale: 1 }, attach: defaultAttach(), ydr: undefined })
        } else if (/\.(glb|gltf|fbx|ydd|ydr)$/i.test(b)) {
          setMsg(`${tr('Abrindo')} ${b}…`)
          const { scene, kind } = await loadScene(b, f.data)
          nameMeshes(scene)
          const box = new THREE.Box3().setFromObject(scene)
          const big = !box.isEmpty() && Math.max(...box.getSize(new THREE.Vector3()).toArray()) > 5
          if (big) r.warnings.push(`${b}: ${tr('maior que 5 m; escala ajustada para 0,01 (FBX costuma vir em centímetros)')}`)
          const ydr = /\.ydr$/i.test(b) ? f.data : undefined
          put({ name: n, label: b.replace(/\.[^.]+$/, ''), obj: { text: '', mtl: '', images, skip: [], scale: big ? 0.01 : 1, scene, sceneKind: kind }, ydr, attach: defaultAttach() })
          if (kind === 'game' && !files.some((x) => base(x.name) === b.replace(/\.(ydd|ydr)$/, '.ytd'))) r.warnings.push(`${b}: ${tr('sem o .ytd de mesmo nome, as texturas saem na cor lisa')}`)
        }
      }
      setItems(out)
      setNotes(r.warnings)
      setMsg('')
      if (!sel && out[0]) setSel(out[0].name)
    } catch (e) { setMsg(errorMessage(e)) }
  }

  const convert = async (i: PlushItem): Promise<PlushItem> => {
    const o = i.obj
    if (!o) return i
    if (o.scene && o.sceneKind === 'game' && i.ydr && untouched(o)) return { ...i, obj: undefined } // .ydr como veio
    let text = o.text
    const textures: Record<string, string> = {}
    const pngs: Array<{ name: string; png: Uint8Array }> = []
    let ytd: Uint8Array | undefined
    if (o.scene) {
      const r = sceneToObj(o.scene, o.skip, flipsUv(o.sceneKind!))
      text = r.text
      // ydd/ydr com .ytd: o material já tem o nome da textura do jogo, o .ytd vai como veio.
      const keep = o.sceneKind === 'game' && !!i.ytd
      for (const m of r.materials) {
        if (keep && m.texture) { textures[m.name] = m.texture; continue }
        // Fail-closed: material pede textura e ela não foi lida → antes saía cor lisa 8×8 (o .ytd de 1 KB).
        if (o.sceneKind === 'game' && m.texture) throw new UserError(`${i.name}: ${tr('o modelo usa a textura')} "${m.texture}" ${tr('e o .ytd de mesmo nome não veio junto.')}`)
        const file = !m.image && m.ref ? findImage(o.images, m.ref) : null
        if (!m.image && m.ref && !file) throw new UserError(`${i.name}: ${tr('o material')} "${m.name}" ${tr('usa a textura')} "${m.ref}" ${tr('e ela não veio junto (envie o .png/.jpg/.webp com o modelo; .tga/.dds: converta antes).')}`)
        const t = textureName(i.name, m.name, r.materials.length === 1)
        textures[m.name] = t
        if (!pngs.some((p) => p.name === t)) pngs.push({ name: t, png: await toPng(m.image ?? file, m.color) })
      }
      ytd = keep && !pngs.length ? i.ytd : undefined
    } else {
      const lib = parseMtl(o.mtl)
      const used = [...new Set(objMeshes(o.text).filter((m) => !o.skip.includes(m.name)).map((m) => m.material))]
      for (const m of used) {
        const t = textureName(i.name, m, used.length === 1)
        textures[m] = t
        if (pngs.some((p) => p.name === t)) continue
        const mm = lib.get(m)
        if (mm?.map && !o.images.get(mm.map)) throw new UserError(`${i.name}: ${tr('o material')} "${m}" ${tr('usa a textura')} "${mm.map}" ${tr('e ela não veio junto (envie o .png/.jpg/.webp com o modelo; .tga/.dds: converta antes).')}`)
        pngs.push({ name: t, png: await toPng(mm?.map ? o.images.get(mm.map) ?? null : null, mm?.kd ?? [0.85, 0.8, 0.75]) })
      }
    }
    if (pngs.length) ytd = await api.buildYtd(pngs)
    // O .ytyp aponta o dicionário <nome>; sem .ytd o jogo desenha o modelo sem textura.
    if (!ytd) throw new UserError(`${i.name}: ${tr('nenhuma textura para gerar o .ytd')}`)
    const ydr = await api.cw.objYdr(text, i.name, { textures, skip: o.scene ? [] : o.skip, yUp: true, scale: o.scale, pivot: o.pivot ?? undefined })
    return { ...i, ydr, ytd, obj: undefined }
  }

  const save = async () => {
    if (check.errors.length || !COMMAND.test(command)) return
    if (!(await canExport('plush_pack'))) return
    setBusy(true)
    try {
      const ready: PlushItem[] = []
      const ytyps = new Map<string, Uint8Array>()
      for (const i of items) {
        setMsg(`${tr('Convertendo')} ${i.name}…`)
        const it = await convert(i)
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
    <div className="grid grid-cols-3 gap-1">{[0, 1, 2].map((ix) => <span key={ix}>{num(a[k][ix]!, (n) => { const v = [...a[k]] as Vec3; v[ix] = n; setAttach({ [k]: v }) }, step)}</span>)}</div>
  )
  const input = 'vl-cut-sm h-7 border border-line bg-ink-900 px-2 text-sand outline-none focus:border-sand'

  return (
    <main className="flex h-full flex-col">
      <PageHeader title={tr('Pelúcias')} meta={tr('.obj, .glb, .fbx, .ydd ou .ydr/.ytd → encaixe, pendurar, animação e pack FiveM com script')} />
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-64 shrink-0 flex-col gap-2 overflow-y-auto border-r border-sand/10 p-3 text-xs">
          <div className="flex gap-1.5">
            <label className={`${btn()} flex-1 cursor-pointer`}>{tr('Adicionar arquivos')}<input type="file" multiple accept=".obj,.mtl,.png,.jpg,.jpeg,.webp,.glb,.gltf,.fbx,.ydd,.ydr,.ytd,.ycd,.zip" className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = '' }} /></label>
            <label className={`${btn()} cursor-pointer`}>{tr('Pasta')}<input type="file" multiple className="hidden" {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { void add(e.target.files); e.target.value = '' }} /></label>
          </div>
          {items.length ? items.map((i) => (
            <button key={i.name} type="button" onClick={() => setSel(i.name)} className={`flex items-center gap-1.5 border px-2 py-1.5 text-left ${i.name === sel ? 'border-sand/60 bg-sand/[0.06]' : 'border-sand/10 hover:border-sand/30'}`}>
              <span className="min-w-0 flex-1 truncate font-mono text-sand">{i.name}</span>
              <span className="font-mono text-[10px] text-sand/55">{i.obj?.scene ? i.obj.sceneKind : i.obj ? 'obj' : 'ydr'}</span>
              <span className={`font-mono text-[10px] ${has(i.ytd || i.obj?.sceneKind === 'gltf' || i.obj?.sceneKind === 'fbx' || (i.obj && !i.obj.scene))}`}>tex</span>
              <span className={`font-mono text-[10px] ${has(i.ycd)}`}>ycd</span>
              <span role="button" tabIndex={0} aria-label={tr('Remover')} className="px-1 text-sand/55 hover:text-sand" onClick={(e) => { e.stopPropagation(); setItems((x) => x.filter((y) => y.name !== i.name)); if (sel === i.name) setSel(null) }}>×</span>
            </button>
          )) : <p className="text-sand/45">{tr('Adicione .obj (com .mtl e imagens), .glb, .fbx, .ydd ou .ydr + .ytd por pelúcia; .ycd é a animação própria do modelo (opcional). O nome do arquivo vira o nome do modelo no jogo.')}</p>}
          {notes.map((n, k) => <p key={k} className="text-sand/55">! {n}</p>)}
          <div className="mt-auto flex flex-col gap-2 border-t border-sand/10 pt-2">
            <label className="flex flex-col gap-1"><span className="text-sand/55">{tr('Nome do resource')}</span>
              <input value={name} onChange={(e) => setName(e.target.value.toLowerCase())} className={`${input} font-mono`} /></label>
            <label className="flex flex-col gap-1"><span className="text-sand/55">{tr('Comando no jogo')}</span>
              <input value={command} onChange={(e) => setCommand(e.target.value.toLowerCase())} aria-invalid={!COMMAND.test(command) || undefined} className={`${input} font-mono`} /></label>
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
          {status ? <p className="pointer-events-none absolute left-3 top-2 font-mono text-[11px] text-sand">{status}</p> : null}
          <p className="pointer-events-none absolute bottom-2 left-3 right-3 text-[11px] text-sand/45">{tr('Prévia aproximada: manequim em pose A, sem a animação do jogo. Calibre o encaixe no jogo com o comando de ajuste.')}{size ? ` · ${size}` : ''}</p>
        </div>

        <aside className="flex w-80 shrink-0 flex-col gap-3 overflow-y-auto border-l border-sand/10 p-3 text-xs">
          <details className="border border-sand/10 p-2" open>
            <summary className="cursor-pointer text-sand/55">{tr('Atalhos do viewport (mouse em cima)')}</summary>
            <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
              {SHORTCUTS.map(([k, d]) => [<dt key={`k${k}`} className="font-mono text-[10px] text-sand">{k}</dt>, <dd key={`d${k}`} className="text-sand/60">{tr(d)}</dd>])}
            </dl>
          </details>
          {cur ? (
            <>
              <label className="flex flex-col gap-1"><span className="text-sand/55">{tr('Nome no inventário')}</span>
                <input value={cur.label ?? ''} onChange={(e) => patchSel((i) => ({ ...i, label: e.target.value.slice(0, 48) }))} className={input} /></label>
              {cur.obj ? (
                <div className="flex flex-col gap-1">
                  <span className="text-sand/55">{tr('Malhas')} ({meshes.length})</span>
                  {meshes.map((m, k) => (
                    <div key={`${m.name}:${m.material}:${k}`} className={`flex items-center gap-2 ${mesh === m.name ? 'bg-sand/[0.08]' : ''}`}>
                      <input type="checkbox" aria-label={m.name} checked={!cur.obj!.skip.includes(m.name)} onChange={(e) => patchObj((o) => ({ ...o, skip: e.target.checked ? o.skip.filter((x) => x !== m.name) : [...o.skip, m.name] }))} />
                      <button type="button" onClick={() => setMesh(m.name)} className="min-w-0 flex-1 truncate text-left font-mono text-sand">{m.name}</button>
                      <span className="max-w-[80px] truncate font-mono text-[10px] text-sand/45" title={m.material}>{m.material}</span>
                      <span className="font-mono text-[10px] text-sand/45">{m.triangles}</span>
                    </div>
                  ))}
                  <label className="mt-1 flex items-center gap-2"><span className="shrink-0 text-sand/55">{tr('Escala')}</span>{num(cur.obj.scale, (n) => patchObj((o) => ({ ...o, scale: n })), 0.01)}</label>
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 text-sand/55">{tr('Pivô')}</span>
                    <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-sand/75">{cur.obj.pivot ? cur.obj.pivot.map((v) => v.toFixed(3)).join(' ') : tr('origem do arquivo')}</span>
                    <button type="button" className={btn()} onClick={() => viewer.current?.pickPivot()}>{tr('Marcar (P)')}</button>
                    {cur.obj.pivot ? <button type="button" className={btn('ghost', 'icon')} aria-label={tr('Tirar pivô')} onClick={() => patchObj((o) => ({ ...o, pivot: null }))}>×</button> : null}
                  </div>
                  {cur.obj.sceneKind === 'game' && cur.ydr && untouched(cur.obj) ? <p className="text-[11px] text-sand/40">{tr('.ydr sai como veio. Mudar escala, pivô ou malhas reconverte com shader simples (perde normal/specular do original).')}</p> : null}
                </div>
              ) : null}
              {bones.length ? (
                <div className="flex flex-col gap-1">
                  <label className="flex items-center gap-2 text-sand/55"><input type="checkbox" checked={skeleton} onChange={(e) => setSkeleton(e.target.checked)} />{tr('Esqueleto')} ({bones.length})</label>
                  <select size={Math.min(8, bones.length)} value={bone ?? ''} onChange={(e) => setBone(e.target.value || null)} className="border border-line bg-ink-900 font-mono text-[11px] text-sand outline-none">
                    {bones.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                  <button type="button" className={btn()} disabled={!bone} onClick={() => { const p = bone ? viewer.current?.boneLocal(bone) : null; if (p) patchObj((o) => ({ ...o, pivot: p })) }}>{tr('Usar osso como pivô')}</button>
                  <p className="text-[11px] text-sand/40">{tr('O esqueleto serve para escolher o pivô. O .ydr da pelúcia sai estático; animação própria só via .ycd feito no Blender/Sollumz.')}</p>
                </div>
              ) : null}
              <div className="flex flex-col gap-1.5 border-t border-sand/10 pt-2">
                <span className="text-sand/55">{tr('Animação, encaixe e pendurar')}</span>
                <select value={a.preset} onChange={(e) => { const p = PRESETS.find((x) => x.id === e.target.value); setAttach(p ? { preset: p.id, hang: null, ...structuredClone(p.attach) } : { preset: 'custom' }) }} className={input}>
                  {PRESETS.map((p) => <option key={p.id} value={p.id}>{tr(p.label)}</option>)}
                  <option value="custom">{tr('Personalizada')}</option>
                </select>
                <select value={a.bone} onChange={(e) => setAttach({ bone: Number(e.target.value) })} className={input}>
                  {BONES.map((b) => <option key={b.id} value={b.id}>{b.name} · {b.id}</option>)}
                </select>
                <p className="text-[11px] text-sand/55">{rig ? tr('Prévia no osso do personagem do jogo (pose de bind): posição em metros nos eixos do osso, rotação na ordem 2, igual ao script.') : tr('Prévia aproximada (manequim sem esqueleto). Configure a pasta do GTA V e escaneie o catálogo para ver no osso real.')}</p>
                {a.hang ? (
                  <div className="grid grid-cols-2 gap-1">
                    <label className="flex flex-col gap-0.5"><span className="text-sand/55">{tr('Balanço (°)')}</span>{num(a.hang.swing, (n) => setAttach({ hang: { ...a.hang!, swing: n } }), 1)}</label>
                    <label className="flex flex-col gap-0.5"><span className="text-sand/55">{tr('Amortecimento')}</span>{num(a.hang.damping, (n) => setAttach({ hang: { ...a.hang!, damping: n } }), 0.01)}</label>
                  </div>
                ) : (
                  <>
                    <input value={a.dict} placeholder={tr('dicionário (ex.: impexp_int-0)')} onChange={(e) => setAttach({ dict: e.target.value.trim(), preset: 'custom' })} className={`${input} font-mono`} />
                    <input value={a.clip} placeholder={tr('clip')} onChange={(e) => setAttach({ clip: e.target.value.trim(), preset: 'custom' })} className={`${input} font-mono`} />
                  </>
                )}
                <label className="flex items-center gap-2 text-sand/55"><input type="checkbox" checked={!!a.hang} onChange={(e) => setAttach({ hang: e.target.checked ? { swing: 15, damping: 0.1 } : null, dict: e.target.checked ? '' : a.dict, clip: e.target.checked ? '' : a.clip })} />{tr('Pendurada (balança ao andar, sem animação do personagem)')}</label>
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
