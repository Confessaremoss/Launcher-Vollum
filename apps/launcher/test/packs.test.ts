import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildWeaponPack, findResources } from '../src/modules/packs/weaponPack.ts'
import { parseManifest } from '../src/modules/packs/manifest.ts'
import { buildPlushPack, groupPlushFiles, plushProblems } from '../src/modules/packs/plushPack.ts'
import { buildResource } from '../src/animator/export/resource.ts'
import { newAttachment, newProject } from '../src/animator/types.ts'
import { unzip, zip } from '../src/animator/export/zip.ts'
import { validateExport } from '../src/core/export/integrity.ts'
import { costOf, gate } from '../src/lib/licensing/tokens.ts'
import { routeAllowed } from '../src/app/moduleRegistry.ts'

const enc = new TextEncoder()
const dec = new TextDecoder()
const rsc = (tag: number) => { const b = new Uint8Array(32); b.set([0x52, 0x53, 0x43, 0x37]); b[20] = tag; return b }
const text = (m: Map<string, Uint8Array>, p: string) => dec.decode(m.get(p)!)

// Mesmo formato do pack de referência de terceiros (manifest com globs, áudio, ptfx, resources:/ fixo
// com nome diferente da pasta), mas com arquivos sintéticos: nada de terceiros entra no repositório.
function darkLike(folder = 'omex-like', weapon = 'WEAPON_APPISTOL_DM', ydr = rsc(1)): Map<string, Uint8Array> {
  const f = new Map<string, Uint8Array>()
  f.set(`${folder}/fxmanifest.lua`, enc.encode(`fx_version 'cerulean'
games { 'gta5' }
client_script 'client.lua'
files {
\t'dlccustomweaponsounds/x_sounds.awc',
\t'sounds_dat/**/*.dat151.rel',
\t'sounds_dat/**/*.dat54.rel',
    "data/**/*",
    "metas/**/*",
}
before_level_meta 'metas/metadat/x2'
data_file 'AUDIO_WAVEPACK' 'dlccustomweaponsounds'
data_file 'AUDIO_SOUNDDATA' 'sounds_dat/x_sounds.dat'
data_file 'WEAPONINFO_FILE' '**/*.meta'
data_file 'WEAPONCOMPONENTSINFO_FILE' '**/*.meta'
data_file "DLC_ITYP_REQUEST" "stream/Maps/weapons_x.ytyp"
author 'Estúdio X'
dmca_notice 'Protegido.'
`))
  f.set(`${folder}/client.lua`, enc.encode("RequestNamedPtfxAsset('fxx')"))
  f.set(`${folder}/dlccustomweaponsounds/x_sounds.awc`, enc.encode('ADAT'))
  f.set(`${folder}/sounds_dat/x_sounds.dat54.rel`, enc.encode('rel'))
  f.set(`${folder}/metas/metadat/x2.meta`, enc.encode('<CDataFileMgr__ContentsOfDataFileXml><dataFiles><Item><filename>resources:/omex-wpn-x/data/dat/xfx.dat</filename><fileType>ENTITYFX_FILE</fileType></Item></dataFiles></CDataFileMgr__ContentsOfDataFileXml>'))
  f.set(`${folder}/data/dat/xfx.dat`, enc.encode('fx'))
  f.set(`${folder}/metas/x/weapons_ap.meta`, enc.encode(`<CWeaponInfoBlob><Infos><Item><Infos><Item type="CWeaponInfo"><Name>${weapon}</Name><AttachPoints><Item><Components><Item><Name>COMPONENT_AT_PI_FLSH</Name></Item></Components></Item></AttachPoints></Item></Infos></Item></Infos></CWeaponInfoBlob>`))
  f.set(`${folder}/stream/Models/w_pi_ap_dm.ydr`, ydr)
  f.set(`${folder}/stream/Maps/weapons_x.ytyp`, rsc(9))
  return f
}

function vellumWeapon(): Map<string, Uint8Array> {
  const p = newProject(); p.attachments = [newAttachment('suppressor')]
  const files = buildResource(p, [{ name: 'w_vl_minhaarma.ydr', data: rsc(2) }], new Map(), new Map([[p.attachments[0]!.id, [{ name: 's.ydr', data: rsc(3) }]]]))
  return new Map(files.map((f) => [f.path, typeof f.data === 'string' ? enc.encode(f.data) : f.data] as [string, Uint8Array]))
}

test('fxmanifest: lê aspas simples/duplas, listas, chamadas e comentários; recusa Lua com lógica', () => {
  const d = parseManifest(`-- topo\nfx_version 'cerulean'\n--[[ bloco\n]]\nfiles { 'a', "b" }\nclient_script('c.lua')\ndata_file 'T' 'p'\n`)
  assert.deepEqual(d.map((x) => [x.key, x.args]), [['fx_version', ['cerulean']], ['files', ['a', 'b']], ['client_script', ['c.lua']], ['data_file', ['T', 'p']]])
  assert.throws(() => parseManifest("local x = 1\nfiles { x }"), /lógica/)
  assert.throws(() => parseManifest("files { 'a'"), /./)
})

test('pack de armas: 2 resources (terceiro + VELLUM) sem colisão, metas em ordem, resources:/ corrigido', () => {
  const srcs = [...findResources('x.zip', darkLike()), ...findResources('v.zip', vellumWeapon())]
  assert.deepEqual(srcs.map((s) => s.name), ['omex-like', 'vellum_minhaarma'])
  const r = buildWeaponPack('meu_pack', srcs)
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.weapons.sort(), ['WEAPON_APPISTOL_DM', 'WEAPON_MINHAARMA'])
  const m = new Map(r.files.map((f) => [f.path, typeof f.data === 'string' ? enc.encode(f.data) : f.data] as [string, Uint8Array]))
  const fx = text(m, 'meu_pack/fxmanifest.lua')
  assert.match(fx, /author 'Estúdio X'; dmca_notice 'Protegido\.'/, 'créditos e aviso do autor ficam no manifest')
  assert.ok(fx.indexOf("'WEAPONCOMPONENTSINFO_FILE'") < fx.indexOf("'WEAPONINFO_FILE'"), 'componentes antes do WEAPONINFO')
  assert.match(fx, /before_level_meta 'packs\/omex-like\/metas\/metadat\/x2'/)
  assert.match(fx, /data_file 'DLC_ITYP_REQUEST' 'stream\/omex-like\/Maps\/weapons_x\.ytyp'/)
  assert.match(fx, /data_file 'AUDIO_WAVEPACK' 'packs\/omex-like\/dlccustomweaponsounds'/)
  assert.match(fx, /'packs\/vellum_minhaarma\/client\/vellum_fx\.lua'/)
  assert.match(text(m, 'meu_pack/packs/omex-like/metas/metadat/x2.meta'), /resources:\/meu_pack\/packs\/omex-like\/data\/dat\/xfx\.dat/)
  assert.ok(r.warnings.some((w) => /omex-wpn-x/.test(w)))
  assert.ok(m.has('meu_pack/stream/omex-like/Models/w_pi_ap_dm.ydr') && m.has('meu_pack/stream/vellum_minhaarma/w_vl_minhaarma.ydr'))
  assert.deepEqual(validateExport('meu_pack.zip', zip(r.files), 'weapon_pack').errors, [])
})

test('pack de armas com 1 resource mantém o layout original', () => {
  const r = buildWeaponPack('so_uma', findResources('v.zip', vellumWeapon()))
  assert.deepEqual(r.errors, [])
  const paths = r.files.map((f) => f.path)
  assert.ok(paths.includes('so_uma/meta/weapons.meta') && paths.includes('so_uma/stream/w_vl_minhaarma.ydr'))
  assert.deepEqual(validateExport('so_uma.zip', zip(r.files), 'weapon_pack').errors, [])
})

test('pack de armas bloqueia o que o jogo sobrescreveria e junta o que é idêntico', () => {
  // Mesmo .ydr idêntico em duas origens: entra uma vez. Mesma arma definida duas vezes: bloqueia.
  const a = findResources('a.zip', darkLike('a', 'WEAPON_A'))
  const b = findResources('b.zip', darkLike('b', 'WEAPON_B'))
  let r = buildWeaponPack('pk', [...a, ...b])
  assert.ok(r.errors.some((e) => /wavepack "dlccustomweaponsounds"/.test(e)), 'mesmo wavepack de áudio')
  assert.ok(r.deduped.some((d) => /w_pi_ap_dm\.ydr/.test(d)))
  const diff = findResources('c.zip', darkLike('c', 'WEAPON_C', rsc(7)))
  r = buildWeaponPack('pk', [...a, ...diff])
  assert.ok(r.errors.some((e) => /w_pi_ap_dm\.ydr" existe em a e em c com conteúdo diferente/.test(e)))
  r = buildWeaponPack('pk', [...findResources('v', vellumWeapon()), ...findResources('w', vellumWeapon())])
  assert.ok(r.errors.some((e) => /WEAPON_MINHAARMA/.test(e)), 'mesma arma duas vezes')
  assert.equal(r.files.length, 0)
  const esc = darkLike('e'); esc.set('e/.fxap', rsc(1))
  assert.ok(buildWeaponPack('pk', findResources('e', esc)).errors.some((e) => /Escrow/.test(e)))
  const ui = darkLike('u'); ui.set('u/fxmanifest.lua', enc.encode("fx_version 'cerulean'\ngame 'gta5'\nui_page 'html/index.html'\n"))
  assert.ok(buildWeaponPack('pk', findResources('u', ui)).errors.some((e) => /ui_page/.test(e)))
  assert.ok(buildWeaponPack('Nome Ruim', findResources('v', vellumWeapon())).errors.length)
})

test('pack de pelúcias no formato do pelucia_valorant, com .ytyp por pelúcia', () => {
  const { items, warnings } = groupPlushFiles([
    { name: 'stream/ecco_a.ydr', data: rsc(1) }, { name: 'stream/ecco_a.ytd', data: rsc(2) }, { name: 'stream/ecco_a.ycd', data: rsc(3) },
    { name: 'ecco_b.ydr', data: rsc(4) }, { name: 'ecco_b.ytd', data: rsc(5) }, { name: 'stream/ecco_a.ytyp', data: rsc(6) },
  ])
  assert.deepEqual(items.map((i) => [i.name, !!i.ydr, !!i.ytd, !!i.ycd]), [['ecco_a', true, true, true], ['ecco_b', true, true, false]])
  assert.ok(warnings.some((w) => /gera o \.ytyp/.test(w)))
  assert.deepEqual(plushProblems('pel', items).errors, [])
  assert.ok(plushProblems('pel', [{ name: 'Nome-Ruim', ydr: rsc(1) }]).errors.length)
  assert.ok(plushProblems('pel', [{ name: 'semydr' }]).errors.some((e) => /falta o \.ydr/.test(e)))
  const files = buildPlushPack('pel', items, new Map([['ecco_a', rsc(7)], ['ecco_b', rsc(8)]]))
  const z = zip(files)
  const m = unzip(z)
  assert.equal(text(m, 'pel/fxmanifest.lua').match(/DLC_ITYP_REQUEST/g)?.length, 2)
  assert.ok(m.has('pel/stream/ecco_a.ycd') && !m.has('pel/stream/ecco_b.ycd') && m.has('pel/stream/ecco_b.ytyp'))
  assert.deepEqual(validateExport('pel.zip', z, 'plush_pack').errors, [])
  assert.throws(() => buildPlushPack('pel', items, new Map([['ecco_a', rsc(7)]])), /ecco_b/)
  // .ytyp sem DLC_ITYP_REQUEST no manifest: o jogo não registra o modelo.
  const bad = new Map(m); bad.set('pel/fxmanifest.lua', enc.encode("fx_version 'cerulean'\ngame 'gta5'\n"))
  assert.ok(validateExport('pel.zip', zip([...bad].map(([path, data]) => ({ path, data }))), 'plush_pack').errors.some((e) => /DLC_ITYP_REQUEST/.test(e)))
})

test('FREE não acessa os packs nem pela rota nem pelo custo, mesmo se a API não mandar o custo', () => {
  for (const r of ['weapon-pack', 'plush'] as const) { assert.equal(routeAllowed(r, false), false); assert.equal(routeAllowed(r, true), true) }
  const free = { plan: 'free' as const, unlimited: true, balance: null, allowance: null, watermark: true, costs: { weapon_pack: 0 } }
  for (const a of ['weapon_pack', 'plush_pack'] as const) {
    assert.equal(costOf(free, a), 'pro')
    assert.deepEqual(gate(free, a), { ok: false, code: 'recurso_pro', have: 0, need: 0 })
    assert.deepEqual(gate({ ...free, plan: 'pro', watermark: false }, a), { ok: true })
  }
})
