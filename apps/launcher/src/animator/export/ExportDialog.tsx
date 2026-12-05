// Janela de exportação: junta os arquivos do modelo (Sollumz) e gera o resource addon pronto para o servidor.
import { useState } from 'react'
import { api, canExport } from '../../api'
import { errorMessage } from '../../messages'
import { SmallButton } from '../controls'
import { pictureCanvas } from '../pictures'
import { attachmentFiles, effectModels } from '../store'
import { Stage } from '../engine'
import type { Project } from '../types'
import { buildResource, effectModelsOf, modelName, pictureFile, resourceName, streamName, weaponCode, type StreamFile } from './resource'
import { readInputs } from '../../modules/packs/input'
import { buildWeaponPack, findResources, PACK_NAME, type SourceResource } from '../../modules/packs/weaponPack'
import { zip } from './zip'
import { CostTag, ShieldToggle } from '../../app/plan'
import { tr } from '../../i18n'

async function imageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = url
  })
}

async function texturesOf(p: Project): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>()
  for (const o of p.materials ?? []) {
    if (!o.map) continue
    const canvas = Stage.processImage(await imageFromUrl(o.map), o)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
    if (blob) out.set(o.material.replace(/[^a-z0-9_-]/gi, '_'), new Uint8Array(await blob.arrayBuffer()))
  }
  return out
}

async function picturesOf(p: Project): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>()
  for (const e of p.effects) {
    if (e.kind !== 'pictures') continue
    const custom = e.customImage ? await imageFromUrl(e.customImage) : null
    const canvas = pictureCanvas(e.picture, custom)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
    if (blob) out.set(pictureFile(e), new Uint8Array(await blob.arrayBuffer()))
  }
  return out
}

export function ExportDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const [streams, setStreams] = useState<StreamFile[]>([])
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const code = weaponCode(project.weapon.code)
  const m = modelName(code)
  const has = (n: string) => streams.some((s) => s.name === n)
  // PRO: juntar outras armas (resources .zip/pasta, do VELLUM ou de terceiros) no mesmo pacote.
  const [extras, setExtras] = useState<SourceResource[]>([])
  const [packName, setPackName] = useState(`${resourceName(code)}_pack`)
  const [problems, setProblems] = useState<{ errors: string[]; warnings: string[] } | null>(null)
  const addExtras = async (list: FileList | null) => {
    setProblems(null)
    try {
      const found: SourceResource[] = []
      for (const g of await readInputs(list)) found.push(...findResources(g.label, g.entries))
      if (!found.length) setError(tr('nenhum fxmanifest.lua (não é um resource).'))
      setExtras((x) => [...x, ...found])
    } catch (e) { setError(errorMessage(e)) }
  }

  const addFiles = async (files: FileList | null) => {
    if (!files) return
    const next = [...streams]
    for (const f of Array.from(files)) {
      const name = streamName(f.name, code)
      if (!name) continue
      const data = new Uint8Array(await f.arrayBuffer())
      const i = next.findIndex((s) => s.name === name)
      if (i >= 0) next[i] = { name, data }
      else next.push({ name, data })
    }
    setStreams(next)
  }

  const run = async () => {
    if (!(await canExport(extras.length ? 'weapon_pack' : 'weapon'))) return
    setBusy(true)
    setError(null)
    try {
      const textures = await texturesOf(project)
      const nextStreams = [...streams]
      if (textures.size > 0 && !nextStreams.some((s) => s.name.endsWith('.ytd'))) {
        const list = Array.from(textures.entries()).map(([name, png]) => ({ name, png }))
        const ytd = await api.buildYtd(list)
        nextStreams.push({ name: `${m}.ytd`, data: ytd })
      }
      const effectYdr = new Map<string, Uint8Array>()
      for (const [id, m] of effectModels) if (m.ydr) effectYdr.set(id, m.ydr)
      // Pré-voo contra crash ao puxar a arma: a arma precisa de esqueleto com gun_root, e cada anexo precisa do
      // osso onde é preso. Faltando, o export para aqui e diz qual osso falta (não gera um .zip que derruba o jogo).
      const weaponYdr = nextStreams.find((x) => x.name === `${m}.ydr`)
      if (weaponYdr) {
        const info = await api.cw.ydrBones(weaponYdr.data)
        const have = new Set(info.bones.map((b) => b.toLowerCase()))
        const missing: string[] = []
        if (!info.skeleton || !have.has('gun_root')) missing.push('gun_root')
        for (const a of project.attachments ?? []) if (a.bone && !have.has(a.bone.toLowerCase())) missing.push(`${a.bone} (${a.name})`)
        if (missing.length) {
          setError(`${m}.ydr: ${tr('faltam ossos no esqueleto da arma')}: ${[...new Set(missing)].join(', ')}. ${tr('Crie esses ossos no Sollumz (armature da arma) e exporte o .ydr de novo; sem eles o jogo fecha ao puxar a arma.')}`)
          return
        }
      }
      // Objetos 3D de efeito são props: registrados num .ytyp próprio (CBaseArchetypeDef), não como arma.
      const fxYtyp = new Map<string, Uint8Array>()
      const ytdNames = new Set(nextStreams.filter((x) => x.name.endsWith('.ytd')).map((x) => x.name.replace(/\.ytd$/, '')))
      for (const x of effectModelsOf(project, effectYdr)) {
        fxYtyp.set(x.model, await api.cw.ytyp(effectYdr.get(x.e.id)!, x.model, false, ytdNames.has(m) ? m : undefined))
      }
      const files = buildResource(project, nextStreams, await picturesOf(project), attachmentFiles, textures, effectYdr, fxYtyp)
      if (!extras.length) {
        setDone(await api.saveExport(`${resourceName(code)}.zip`, zip(files), 'weapon'))
        return
      }
      // Pack: esta arma + as outras, sem sobrescrever nada (conflito bloqueia e aparece na lista).
      const enc = new TextEncoder()
      const mine = findResources(resourceName(code), new Map(files.map((f) => [f.path, typeof f.data === 'string' ? enc.encode(f.data) : f.data] as [string, Uint8Array])))
      const r = buildWeaponPack(packName, [...mine, ...extras])
      setProblems({ errors: r.errors, warnings: r.warnings })
      if (r.errors.length || !r.files.length) return
      setDone(await api.saveExport(`${packName}.zip`, zip(r.files), 'weapon_pack'))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70" role="dialog" aria-modal="true" aria-label={tr('Exportar arma')}>
      <div className="relative w-[min(544px,90%)] max-h-[90%] overflow-y-auto rounded-none border border-sand/20 bg-ink-900 p-6">
        <div className="relative flex flex-col gap-5">
          <div>
            <p className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55"><span aria-hidden="true" className="h-px w-6 bg-wine" />{tr('Exportar arma')}</p>
            <h2 className="mt-2 text-2xl font-bold text-sand">{project.weapon.displayName}</h2>
            <p className="font-mono text-xs text-sand/55">{code} {' '}{tr('· resource')}{' '}{resourceName(code)} {' '}{tr('· modelo')}{' '}{m}</p>
          </div>

          <div className="flex flex-col gap-2 rounded-none border border-sand/10 p-4">
            <p className="text-sm text-sand/75">{tr('Arquivos do modelo exportados pelo')}{' '}<span className="text-sand">{tr('Sollumz')}</span> {' '}{tr('(Blender → .ydr e .ytd). O VELLUM renomeia para o nome da arma.')}</p>
            {[[`${m}.ydr`, tr('Modelo (.ydr)')], [`${m}.ytd`, tr('Texturas (.ytd)')], [`${m}_hi.ydr`, tr('Modelo alta definição (opcional)')]].map(([n, l]) => (
              <div key={n} className="flex items-center justify-between text-sm">
                <span className="text-sand/75">{l}</span>
                <span className={`font-mono text-xs ${has(n!) ? 'text-sand' : 'text-sand/35'}`}>{has(n!) ? '✓ ' + n : 'faltando'}</span>
              </div>
            ))}
            <label className="mt-1 w-fit cursor-pointer inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap vl-cut-sm border border-sand/20 bg-ink-900 px-2.5 text-xs font-medium text-sand/75 transition-colors hover:border-sand/[0.38] hover:text-sand">
              {tr('Escolher .ydr / .ytd')}<input type="file" multiple accept=".ydr,.ytd" className="hidden" onChange={(e) => { void addFiles(e.target.files); e.target.value = '' }} />
            </label>
            {!has(`${m}.ydr`) || !has(`${m}.ytd`) ? <p className="text-xs text-sand/75">{tr('Sem o .ydr e o .ytd a arma é criada no servidor, mas fica invisível na mão.')}</p> : null}
          </div>

          <ul className="flex flex-col gap-1 text-xs text-sand/55">
            <li>{tr('◆ fxmanifest.lua, weapons.meta, weaponarchetypes.meta, weaponanimations.meta')}</li>
            <li>{tr('◆ Script dos efeitos (')}{project.effects.length} efeito{project.effects.length === 1 ? '' : 's'}{tr(') visível para quem estiver perto')}</li>
            <li>◆ {(project.attachments ?? []).length} {' '}{tr('anexo(s) como componentes da arma ·')}{' '}{(project.materials ?? []).filter((m) => m.map).length} {' '}{tr('textura(s) editada(s)')}</li>
            <li>{tr('◆ LEIA-ME com instalação e os trechos do ox_inventory e do qb-core')}</li>
          </ul>

          <div className="flex flex-col gap-2 border border-sand/10 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-sand">{tr('Juntar outras armas neste pacote')}</p>
              <div className="flex gap-1.5">
                <label className="inline-flex h-7 cursor-pointer items-center vl-cut-sm border border-sand/20 px-2.5 text-xs text-sand/75 hover:text-sand">{tr('Adicionar .zip')}<input type="file" multiple accept=".zip" className="hidden" onChange={(e) => { void addExtras(e.target.files); e.target.value = '' }} /></label>
                <label className="inline-flex h-7 cursor-pointer items-center vl-cut-sm border border-sand/20 px-2.5 text-xs text-sand/75 hover:text-sand">{tr('Pasta')}<input type="file" multiple className="hidden" {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { void addExtras(e.target.files); e.target.value = '' }} /></label>
              </div>
            </div>
            {extras.length ? (
              <>
                {extras.map((x, i) => (
                  <div key={`${x.name}:${i}`} className="flex items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate font-mono text-sand/75">{x.name}</span>
                    <span className="font-mono text-[11px] text-sand/35">{x.files.size}</span>
                    <button type="button" className="px-1 text-sand/55 hover:text-sand" aria-label={tr('Remover')} onClick={() => setExtras((e) => e.filter((_, k) => k !== i))}>×</button>
                  </div>
                ))}
                <label className="flex items-center gap-2 text-xs text-sand/55">{tr('Nome do resource')}
                  <input value={packName} onChange={(e) => setPackName(e.target.value.toLowerCase())} aria-invalid={!PACK_NAME.test(packName) || undefined}
                    className="vl-cut-sm h-7 flex-1 border border-line bg-ink px-2 font-mono text-sand outline-none focus:border-sand" />
                </label>
              </>
            ) : <p className="text-xs text-sand/45">{tr('Opcional: .zip ou pasta de outras armas (do VELLUM ou de outros criadores). Sai um resource só, sem sobrescrever nada.')}</p>}
            {problems?.errors.map((e, i) => <p key={`e${i}`} role="alert" className="text-xs text-sand">✕ {e}</p>)}
            {problems?.warnings.map((w, i) => <p key={`w${i}`} className="text-xs text-sand/55">! {w}</p>)}
          </div>

          {done ? (
            <p className="vl-cut-sm border border-wine bg-wine/[0.18] px-3 py-2 text-sm text-sand">{tr('Pronto! Salvo em')}{' '}<span className="break-all font-mono text-xs">{done}</span>. Extraia e coloque a pasta em resources/.</p>
          ) : null}
          {error ? <p role="alert" className="text-sm text-sand">{error}</p> : null}

          <ShieldToggle />
          <div className="flex justify-end gap-2">
            <SmallButton onClick={onClose}>{tr('Fechar')}</SmallButton>
            <SmallButton tone="primary" disabled={busy} onClick={() => void run()}>{busy ? tr('Gerando…') : tr('Exportar addon (.zip)')}<CostTag action={extras.length ? 'weapon_pack' : 'weapon'} /></SmallButton>
          </div>
        </div>
      </div>
    </div>
  )
}
