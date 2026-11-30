import test from 'node:test'
import assert from 'node:assert/strict'
import { zip } from '../src/animator/export/zip.ts'
import { animationsMeta, buildResource, modelName } from '../src/animator/export/resource.ts'
import { newProject } from '../src/animator/types.ts'
import { pathProblem, validateExport, xmlProblem } from '../src/core/export/integrity.ts'
import { collectionOf, fxmanifest as tattooManifest, labelsLua, overlaysXml, shopTattooMeta } from '../src/modules/tattoo/pack.ts'

const rsc = (n = 32) => { const b = new Uint8Array(n); b.set([0x52, 0x53, 0x43, 0x37]); return b }
const enc = (s: string) => new TextEncoder().encode(s)

test('arma: pacote gerado passa; sem .ydr, vazio ou corrompido bloqueia', () => {
  const p = newProject()
  const m = modelName(p.weapon.code)
  const ok = zip(buildResource(p, [{ name: `${m}.ydr`, data: rsc() }, { name: `${m}.ytd`, data: rsc() }], new Map()))
  assert.deepEqual(validateExport('arma.zip', ok, 'weapon').errors, [])
  const noYdr = validateExport('arma.zip', zip(buildResource(p, [{ name: `${m}.ytd`, data: rsc() }], new Map())), 'weapon')
  assert.ok(noYdr.errors.some((e) => /sem \.ydr/.test(e)))
  const empty = validateExport('arma.zip', zip(buildResource(p, [{ name: `${m}.ydr`, data: new Uint8Array() }], new Map())), 'weapon')
  assert.ok(empty.errors.some((e) => /arquivo vazio/.test(e)))
  const bad = validateExport('arma.zip', zip(buildResource(p, [{ name: `${m}.ydr`, data: enc('não é rsc7 de verdade') }], new Map())), 'weapon')
  assert.ok(bad.errors.some((e) => /não é RSC7/.test(e)))
  const noYtd = validateExport('arma.zip', zip(buildResource(p, [{ name: `${m}.ydr`, data: rsc() }], new Map())), 'weapon')
  assert.deepEqual(noYtd.errors, [])
  assert.ok(noYtd.warnings.some((w) => /sem \.ytd/.test(w)))
})

test('arma: weaponanimations.meta atual tem WeaponSwapData (sem ele o jogo fecha ao puxar)', () => {
  const meta = animationsMeta(newProject())
  assert.match(meta, /<WeaponSwapData ref="SWAP_DEFAULT" \/>/)
  assert.doesNotMatch(meta, /SwapWeaponClipSetHash|AimingDownTheBarrelAnimInfo/)
  assert.equal(xmlProblem(meta), null)
})

test('fxmanifest citando arquivo que não existe bloqueia', () => {
  const z = zip([
    { path: 'r/fxmanifest.lua', data: "fx_version 'cerulean'\ngame 'gta5'\nfiles { 'data/vehicles.meta' }\ndata_file 'VEHICLE_METADATA_FILE' 'data/vehicles.meta'\n" },
    { path: 'r/stream/car.yft', data: rsc() },
  ])
  const r = validateExport('car.zip', z, 'vehicle')
  assert.ok(r.errors.some((e) => /cita "data\/vehicles\.meta"/.test(e)))
})

test('tatuagem gerada passa', () => {
  const t = { name: 'vt_tat_000_m', label: 'x', zone: 'ZONE_TORSO' as const, gender: 'male' as const, uv: { x: 0.5, y: 0.5 }, scale: { x: 0.1, y: 0.1 }, rotation: 0, price: 1 }
  const z = zip([
    { path: 'vt/stream/vt_tat_000_m.ytd', data: rsc() },
    { path: `vt/${collectionOf('vt')}.xml`, data: overlaysXml([t], collectionOf('vt')) },
    { path: 'vt/shop_tattoo.meta', data: shopTattooMeta([t], collectionOf('vt')) },
    { path: 'vt/labels.lua', data: labelsLua([t]) },
    { path: 'vt/fxmanifest.lua', data: tattooManifest('vt') },
  ])
  assert.deepEqual(validateExport('vt.zip', z, 'tattoo').errors, [])
})

test('caminhos e XML inválidos', () => {
  assert.ok(pathProblem('../x.lua'))
  assert.ok(pathProblem('a\\b.ydr'))
  assert.ok(pathProblem('a/b:c.ytd'))
  assert.equal(pathProblem('loja/stream/mp_m_freemode_01_loja^jbib_000_u.ydd'), null)
  assert.match(xmlProblem('<A><B></B>') ?? '', /não fecha/)
  assert.ok(validateExport('x.zip', zip([{ path: 'r/fxmanifest.lua', data: "fx_version 'cerulean'\ngame 'gta5'\n" }, { path: 'r/stream/a.ydr', data: rsc() }, { path: 'r/a.meta', data: '<A>' }]), 'weapon').errors.some((e) => /XML inválido/.test(e)))
  assert.deepEqual(validateExport('print.zip', zip([{ path: 'print.png', data: enc('png') }]), 'raw').errors, [])
  assert.deepEqual(validateExport('peca_obj.zip', zip([{ path: 'peca.obj', data: enc('v 0 0 0') }]), 'cloth').errors, [])
})

test('tatuagem: overlay sem .ytd do txdHash ou sem nameHash da coleção bloqueia', () => {
  const tat = { name: 'vt_tat_000_m', label: 'X', zone: 'ZONE_TORSO' as const, gender: 'male' as const, uv: { x: 0.5, y: 0.5 }, scale: { x: 0.1, y: 0.1 }, rotation: 0, price: 1 }
  const base = [
    { path: `vt/${collectionOf('vt')}.xml`, data: overlaysXml([tat], collectionOf('vt')) },
    { path: 'vt/shop_tattoo.meta', data: shopTattooMeta([tat], collectionOf('vt')) },
    { path: 'vt/labels.lua', data: labelsLua([tat]) },
    { path: 'vt/fxmanifest.lua', data: tattooManifest('vt') },
  ]
  assert.deepEqual(validateExport('t.zip', zip([...base, { path: 'vt/stream/vt_tat_000_m.ytd', data: rsc() }]), 'tattoo').errors, [])
  const semYtd = validateExport('t.zip', zip([...base, { path: 'vt/stream/outro.ytd', data: rsc() }]), 'tattoo')
  assert.ok(semYtd.errors.some((e) => /falta stream\/vt_tat_000_m\.ytd/.test(e)))
  const semHash = base.map((f) => f.path.endsWith('.xml') ? { ...f, data: (f.data as string).replace(/<nameHash>vt_overlays<\/nameHash>/, '') } : f)
  assert.ok(validateExport('t.zip', zip([...semHash, { path: 'vt/stream/vt_tat_000_m.ytd', data: rsc() }]), 'tattoo').errors.some((e) => /nameHash> da coleção/.test(e)))
})

test('carro: vehicles.meta sem modelName igual ao .yft bloqueia (não spawna)', async () => {
  const { fxmanifest } = await import('../src/modules/vehicle/armorScript.ts')
  const fx = fxmanifest([{ name: 'vehicles_carro.meta', kind: 'VEHICLE_METADATA_FILE' }], false)
  const meta = '<CVehicleModelInfo__InitDataList><InitDatas><Item><modelName>meucarro</modelName></Item></InitDatas></CVehicleModelInfo__InitDataList>'
  const pack = (yft: string) => zip([{ path: 'c/fxmanifest.lua', data: fx }, { path: 'c/data/vehicles_carro.meta', data: meta }, { path: `c/stream/${yft}`, data: rsc() }])
  assert.deepEqual(validateExport('c.zip', pack('meucarro.yft'), 'vehicle').errors, [])
  assert.ok(validateExport('c.zip', pack('outro.yft'), 'vehicle').errors.some((e) => /não spawna/.test(e)))
})
