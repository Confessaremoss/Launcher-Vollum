// Texture & Shader Lab: troca e ajusta as texturas e os materiais da arma aberta, com prévia em 3D.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { api, canExport } from '../api'
import { Colors, Num, Section, Slider, SmallButton } from '../animator/controls'
import { Stage } from '../animator/engine'
import { zip } from '../animator/export/zip'
import { modelName } from '../animator/export/resource'
import { suggestTexName, validTexName, ytdProblem } from '../animator/export/textureNames'
import { effectImages, effectModels, modelStore, projectStore } from '../animator/store'
import { newMaterialOverride, type MaterialOverride } from '../animator/types'
import { errorMessage } from '../messages'
import { readWeaponModel } from '../animator/openModel'
import { CostTag, ShieldToggle } from '../app/plan'
import { tr } from '../i18n'

const PRESETS: Array<{ name: string; o: Partial<MaterialOverride> }> = [
  { name: 'Metal escovado', o: { roughness: 0.35, metalness: 1, tint: '#d9d9d9' } },
  { name: 'Preto fosco', o: { roughness: 0.9, metalness: 0.2, tint: '#202020' } },
  { name: 'Cromado', o: { roughness: 0.05, metalness: 1, tint: '#ffffff' } },
  { name: 'Ouro', o: { roughness: 0.25, metalness: 1, tint: '#d4a017' } },
  { name: tr('Bordô VELLUM'), o: { roughness: 0.4, metalness: 0.6, tint: '#FFFFFF' } },
  { name: 'Neon', o: { emissive: '#ff2d55', emissiveIntensity: 2.5 } },
]

function readAsDataUrl(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = reject
    r.readAsDataURL(f)
  })
}

export function TextureLab({ active, onAnimator }: { active: boolean; onAnimator: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const project = useSyncExternalStore(projectStore.subscribe, projectStore.get)
  const model = useSyncExternalStore(modelStore.subscribe, modelStore.get)
  const [materials, setMaterials] = useState<string[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [ytdName, setYtdName] = useState<string | null>(null)

  useEffect(() => {
    if (!host.current) return
    const s = new Stage(host.current)
    stage.current = s
    return () => s.dispose()
  }, [])
  useEffect(() => stage.current?.setActive(active), [active])
  useEffect(() => {
    if (!model || !stage.current) return
    void stage.current.load(model.buffer.slice(0), model.name).then((info) => {
      setMaterials(info.materialNames)
      setSelected((cur) => (cur && info.materialNames.includes(cur) ? cur : info.materialNames[0] ?? null))
      stage.current?.applyProject(projectStore.get())
    })
  }, [model])
  useEffect(() => stage.current?.applyProject(project), [project])
  // Mesmos efeitos do Gun Animator: objeto 3D girando e PNG próprio (nada de imagem padrão no lugar).
  const fxApplied = useRef(new Map<string, unknown>())
  useEffect(() => {
    const st = stage.current
    if (!st || !active) return
    for (const e of project.effects) {
      if (e.kind !== 'pictures') continue
      const m = effectModels.get(e.id) ?? null
      if (fxApplied.current.get(`m:${e.id}`) !== m) {
        fxApplied.current.set(`m:${e.id}`, m)
        void st.setEffectModel(e.id, m?.glb ?? null, m?.name)
      }
      const img = effectImages.get(e.id) ?? null
      if (fxApplied.current.get(`i:${e.id}`) !== img) {
        fxApplied.current.set(`i:${e.id}`, img)
        st.setCustomImage(e.id, img)
      }
    }
  }, [project, active, model])
  // Ctrl+S salva as texturas (só com esta tela aberta).
  const saveRef = useRef<() => void>(() => {})
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!active || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return
      e.preventDefault()
      saveRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])

  const overrides = project.materials ?? []
  const ytdFile = ytdName ?? modelName(project.weapon.code)
  const texName = (ov: MaterialOverride) => ov.textureName ?? suggestTexName(ov.material)
  const field = 'h-7 w-full min-w-0 vl-cut-sm border bg-ink-800 px-2 font-mono text-[11px] tabular-nums text-sand outline-none focus:border-sand'
  const current = selected ? overrides.find((o) => o.material === selected) : undefined
  const o = current ?? (selected ? newMaterialOverride(selected) : null)
  const set = (patch: Partial<MaterialOverride>) => {
    if (!selected || !o) return
    const next = { ...o, ...patch }
    const p = projectStore.get()
    const list = p.materials ?? []
    projectStore.set({ ...p, materials: list.some((x) => x.material === selected) ? list.map((x) => (x.material === selected ? next : x)) : [...list, next] })
  }
  const reset = () => {
    if (!selected) return
    const p = projectStore.get()
    projectStore.set({ ...p, materials: (p.materials ?? []).filter((x) => x.material !== selected) })
  }

  const exportTextures = async () => {
    if (!(await canExport('texture'))) return
    setMsg(null)
    try {
      // .ytd com nome escolhido: cada textura com o nome que o shader do .ydr procura (BC3, mipmaps, potência de 2).
      const ytd = ytdFile
      const edited = overrides.filter((ov) => ov.map)
      const names = edited.map(texName)
      const problem = ytdProblem(ytd, names)
      if (problem) { setMsg(problem); return }
      const files: Array<{ path: string; data: Uint8Array | string }> = []
      const textures: Array<{ name: string; png: Uint8Array }> = []
      for (const [i, ov] of edited.entries()) {
        const img = new Image()
        img.src = ov.map!
        await img.decode()
        const canvas = Stage.processImage(img, ov)
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
        if (!blob) { setMsg(`Não foi possível gerar a textura de ${ov.material}.`); return }
        const png = new Uint8Array(await blob.arrayBuffer())
        textures.push({ name: names[i]!, png })
        files.push({ path: `png/${names[i]}.png`, data: png })
      }
      files.unshift({ path: `${ytd}.ytd`, data: await api.buildYtd(textures) })
      files.push({ path: 'materiais.json', data: JSON.stringify(overrides.map(({ map: _m, ...rest }) => rest), null, 2) })
      const path = await api.saveExport(`${ytd}.zip`, zip(files), 'texture')
      setMsg(`${ytd}.ytd (${textures.length} textura(s): ${names.join(', ')}) salvo em ${path}. Para trocar na arma, o nome da textura tem que ser o mesmo da textura original do material.`)
    } catch (e) {
      setMsg(errorMessage(e))
    }
  }

  saveRef.current = () => void exportTextures()

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-sand/10 bg-ink-900 px-3">
        <div className="flex items-center gap-3">
          <p className="text-sm font-semibold text-sand">{tr('Texture & Shader Lab')}</p>
          {model ? <p className="truncate text-xs text-sand/55">{model.name} · {materials.length} {' '}{tr('materiais ·')}{' '}{overrides.length} editados</p> : null}
        </div>
        <div className="w-44 shrink-0"><ShieldToggle compact /></div>
        <SmallButton tone="primary" onClick={() => void exportTextures()} disabled={!overrides.some((x) => x.map)} title={tr('Salva as texturas trocadas num .zip em Downloads\\VELLUM')}>{tr('Salvar')}<CostTag action="texture" /> <kbd className="font-mono text-[10px] text-sand/75">{tr('Ctrl S')}</kbd></SmallButton>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-52 shrink-0 flex-col overflow-y-auto border-r border-sand/10 bg-ink-900">
          <Section title={tr('Materiais')} hint={tr('Escolha o material que você quer mudar.')}>
            {!model ? <p className="text-xs text-sand/35">{tr('Abra uma arma no Gun Animator.')}</p> : null}
            {materials.map((m) => {
              const edited = overrides.some((x) => x.material === m)
              return (
                <button key={m} type="button" onClick={() => setSelected(m)}
                  className={`flex items-center justify-between truncate vl-cut-sm px-2 py-1 text-left text-[11px] ${selected === m ? 'bg-wine/[0.18] text-sand' : 'text-sand/75 hover:bg-sand/5 hover:text-sand'}`}>
                  <span className="truncate">{m}</span>{edited ? <span className="text-sand">●</span> : null}
                </button>
              )
            })}
          </Section>
          <Section title={tr('Arquivo .ytd')} hint={tr('Nome do .ytd gerado ao salvar. Com o nome do modelo da arma, o weaponarchetypes já aponta para ele.')}>
            <input aria-label={tr('Nome do .ytd')} value={ytdFile} maxLength={63} spellCheck={false}
              onChange={(e) => setYtdName(e.target.value.toLowerCase())}
              className={`${field} ${validTexName(ytdFile) ? 'border-sand/20' : 'border-wine-hover'}`} />
          </Section>
        </aside>
        <div className="relative min-w-0 flex-1">
          <div ref={host} className="absolute inset-0" />
          {!model ? (
            <div className="absolute inset-0 grid place-items-center">
              <div className="flex flex-col items-center gap-2 vl-cut-sm border border-dashed border-sand/20 bg-ink-900 px-6 py-5 text-center">
                <p className="text-base font-semibold text-sand">{tr('Nenhuma arma aberta')}</p>
                <p className="max-w-xs text-sm text-sand/55">{tr('Abra a arma aqui mesmo (.ydr, .glb, .gltf, .fbx, .obj). Ela fica aberta no Gun Animator também.')}</p>
                <div className="flex gap-2">
                  <label className="vl-cut-sm inline-flex h-7 cursor-pointer items-center border border-sand bg-sand px-3 text-xs font-medium text-ink hover:bg-sand/85">
                    {tr('Abrir arma')}<input type="file" accept=".ydr,.glb,.gltf,.fbx,.obj" className="hidden" onChange={(e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (f) void readWeaponModel(f).then((m) => { modelStore.set({ name: m.glbName, buffer: m.buffer }); projectStore.set({ ...projectStore.get(), model: m.name }) }).catch((err) => setMsg(errorMessage(err)))
                    }} />
                  </label>
                  <SmallButton onClick={onAnimator}>{tr('Ir para o Gun Animator')}</SmallButton>
                </div>
              </div>
            </div>
          ) : null}
          {msg ? <div role="status" className="absolute inset-x-3 bottom-3 vl-cut-sm border border-wine bg-ink-900 px-3 py-2 text-sm text-sand">{msg} <button type="button" className="ml-2 text-sand/55 underline" onClick={() => setMsg(null)}>fechar</button></div> : null}
        </div>
        <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-sand/10 bg-ink-900">
          {o && selected ? (
            <>
              <Section title={selected} right={current ? <button type="button" onClick={reset} className="text-xs text-sand/55 hover:text-sand">{tr('desfazer tudo')}</button> : null}>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((p) => <SmallButton key={p.name} onClick={() => set(p.o)}>{p.name}</SmallButton>)}
                </div>
              </Section>
              <Section title={tr('Textura')} hint={tr('PNG, JPG ou WEBP. Para .dds, converta antes (o navegador não lê .dds).')}>
                {o.map ? <img src={o.map} alt="" className="h-28 w-full vl-cut-sm border border-sand/10 object-contain" /> : <p className="text-xs text-sand/35">{tr('Usando a textura original do modelo.')}</p>}
                <div className="flex gap-2">
                  <label className="cursor-pointer inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap vl-cut-sm border border-sand/20 bg-ink-900 px-2.5 text-xs font-medium text-sand/75 transition-colors hover:border-sand/[0.38] hover:text-sand">
                    {o.map ? tr('Trocar imagem') : tr('Escolher imagem')}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (f) set({ map: await readAsDataUrl(f) })
                      e.target.value = ''
                    }} />
                  </label>
                  {o.map ? <SmallButton onClick={() => set({ map: null })}>{tr('Voltar à original')}</SmallButton> : null}
                </div>
                {o.map ? (
                  <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-[0.12em] text-sand/75">
                    {tr('Nome da textura no .ytd')}<input value={texName(o)} maxLength={63} spellCheck={false} onChange={(e) => set({ textureName: e.target.value.toLowerCase() })}
                      className={`${field} normal-case tracking-normal ${validTexName(texName(o)) ? 'border-sand/20' : 'border-wine-hover'}`} />
                  </label>
                ) : null}
              </Section>
              <Section title={tr('Ajustes da imagem')}>
                <Slider label={tr('Brilho')} min={0} max={2} value={o.brightness} onChange={(v) => set({ brightness: v })} />
                <Slider label={tr('Contraste')} min={0} max={2} value={o.contrast} onChange={(v) => set({ contrast: v })} />
                <Slider label={tr('Saturação')} min={0} max={2} value={o.saturation} onChange={(v) => set({ saturation: v })} />
                <Slider label={tr('Matiz')} unit="°" min={-180} max={180} step={1} value={o.hue} onChange={(v) => set({ hue: v })} />
              </Section>
              <Section title={tr('Material')}>
                <span className="text-xs text-sand/55">{tr('Cor (multiplica a textura)')}</span>
                <Colors value={[o.tint]} onChange={(c) => set({ tint: c[0] ?? o.tint })} />
                <Slider label={tr('Aspereza')} min={0} max={1} value={o.roughness} onChange={(v) => set({ roughness: v })} hint={tr('0 = espelhado, 1 = fosco')} />
                <Slider label={tr('Metálico')} min={0} max={1} value={o.metalness} onChange={(v) => set({ metalness: v })} />
              </Section>
              <Section title={tr('Brilho próprio (emissivo)')}>
                <Colors value={[o.emissive]} onChange={(c) => set({ emissive: c[0] ?? o.emissive })} />
                <Slider label={tr('Intensidade')} min={0} max={10} step={0.1} value={o.emissiveIntensity} onChange={(v) => set({ emissiveIntensity: v })} />
              </Section>
              <Section title={tr('Textura animada')} hint={tr('Faz a textura correr pela peça (veios, energia, fluxo).')}>
                <div className="grid grid-cols-2 gap-2">
                  <Num label={tr('Velocidade U')} step={0.05} value={o.scrollU} onChange={(v) => set({ scrollU: v })} />
                  <Num label={tr('Velocidade V')} step={0.05} value={o.scrollV} onChange={(v) => set({ scrollV: v })} />
                </div>
              </Section>
            </>
          ) : (
            <Section title={tr('Materiais')}><p className="text-sm text-sand/55">{tr('Escolha um material na lista.')}</p></Section>
          )}
        </aside>
      </div>
    </div>
  )
}
