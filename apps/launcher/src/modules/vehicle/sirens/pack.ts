// Pacote FiveM da Sirene / Lightbar: stream/ (.yft com os ossos de sirene movidos, _hi.yft igual, .ytd),
// data/ (carcols.meta com o <Sirens>, carvariations.meta com o sirenSettings, vehicles.meta com o som)
// e fxmanifest.lua. Os outros .meta do addon vão como vieram.
import { api } from '../../../api'
import { zip } from '../../../animator/export/zip'
import { fxmanifest } from '../armorScript'
import { editedYtd } from '../packer'
import { vehicleStore, type Vehicle } from '../store'
import { buildCarcols, buildCarvariations, moves, patchVehiclesAudio, type SirenSetup } from './model'

const text = (b: Uint8Array) => new TextDecoder().decode(b).replace(/^﻿/, '')

export async function buildSirenPack(v: Vehicle, c: SirenSetup): Promise<{ data: Uint8Array; notes: string[] }> {
  const notes: string[] = []
  const enc = new TextEncoder()
  const root = v.name
  const mv = moves(c)
  const files: Array<{ path: string; data: Uint8Array }> = []
  // .yft só é regravado se algum osso de sirene mudou de lugar ou de ângulo.
  const yft = mv.length ? await api.cw.vehicleEdit(v.yft.data, { remove: [], glass: [], bones: mv }) : v.yft.data
  files.push({ path: `${root}/stream/${v.yft.name}`, data: yft })
  if (v.hi) files.push({ path: `${root}/stream/${v.hi.name}`, data: mv.length ? await api.cw.vehicleEdit(v.yft.data, { remove: [], glass: [], bones: mv }, v.hi.data) : v.hi.data })
  const ytd = await editedYtd(v, vehicleStore.replaced())
  if (v.ytd && ytd) files.push({ path: `${root}/stream/${v.ytd.name}`, data: ytd })

  const find = (n: string) => v.metas.find((m) => m.name.toLowerCase() === n)
  const carcols = find('carcols.meta')
  const variations = find('carvariations.meta')
  const vehicles = find('vehicles.meta')
  const out = new Map<string, Uint8Array>()
  for (const m of v.metas) out.set(m.name, m.data)

  out.set(carcols?.name ?? 'carcols.meta', enc.encode(buildCarcols(c, carcols ? text(carcols.data) : null)))
  const vr = buildCarvariations(v.name, c.id, variations ? text(variations.data) : null)
  out.set(variations?.name ?? 'carvariations.meta', enc.encode(vr.xml))
  if (vr.created) notes.push('carvariations.meta criado (o addon não tinha): confira cores e kits do carro.')
  if (c.audio) {
    const patched = vehicles ? patchVehiclesAudio(v.name, c.audio, text(vehicles.data)) : null
    if (vehicles && patched) out.set(vehicles.name, enc.encode(patched))
    else notes.push(`Som ${c.audio} não aplicado: ${vehicles ? `o vehicles.meta não tem o modelo ${v.name}` : 'o addon não tem vehicles.meta'}. Mude <audioNameHash> à mão.`)
  }
  for (const [name, data] of out) files.push({ path: `${root}/data/${name}`, data })

  files.push({
    path: `${root}/README_SIRENE.txt`,
    data: enc.encode(`VELLUM · Sirene / Lightbar (${v.name})
sirenSettings: ${c.id} (${c.name}) — no carcols.meta (<Sirens>) e no carvariations.meta (<sirenSettings>).
Sirenes ligadas: ${c.sirens.filter((s) => s.enabled).map((s) => `siren${s.slot}`).join(', ')}
Ossos movidos no .yft: ${mv.length ? mv.map((m) => m.name).join(', ') : 'nenhum'}
Som: ${c.audio || 'o do vehicles.meta'}

Instalar: copie a pasta ${root} para resources/ e adicione "ensure ${root}" no server.cfg.
No jogo: entre no carro e aperte E para ligar/desligar a sirene (padrão do GTA; scripts de sirene do servidor podem usar outra tecla).
ID: o jogo base só diferencia 1–254. Se outro addon do servidor usar o mesmo ID, as luzes se misturam:
troque o ID no VELLUM e exporte de novo.
${notes.map((n) => `Aviso: ${n}`).join('\n')}
`),
  })
  files.push({ path: `${root}/fxmanifest.lua`, data: enc.encode(fxmanifest([...out.keys()], false)) })
  return { data: zip(files), notes }
}
