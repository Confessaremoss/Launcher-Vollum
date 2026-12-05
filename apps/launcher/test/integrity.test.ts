import test from 'node:test'
import assert from 'node:assert/strict'
import { zip } from '../src/animator/export/zip.ts'
import { animationsMeta, buildResource, modelName } from '../src/animator/export/resource.ts'
import { newProject } from '../src/animator/types.ts'
import { metaNumberProblems, pathProblem, rscMemory, validateExport, xmlProblem } from '../src/core/export/integrity.ts'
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
  const meta = '<CVehicleModelInfo__InitDataList><InitDatas><Item><modelName>meucarro</modelName><txdName>meucarro</txdName><handlingId>MEUCARRO</handlingId><gameName>MEUCARRO</gameName></Item></InitDatas></CVehicleModelInfo__InitDataList>'
  const pack = (yft: string) => zip([{ path: 'c/fxmanifest.lua', data: fx }, { path: 'c/data/vehicles_carro.meta', data: meta }, { path: `c/stream/${yft}`, data: rsc() }, { path: 'c/stream/meucarro.ytd', data: rsc() }])
  assert.deepEqual(validateExport('c.zip', pack('meucarro.yft'), 'vehicle').errors, [])
  assert.ok(validateExport('c.zip', pack('outro.yft'), 'vehicle').errors.some((e) => /não spawna/.test(e)))
})

test('metas: vírgula decimal, NaN, Infinity e vazio bloqueiam; enum e booleano passam', () => {
  const bad = metaNumberProblems('<a><fMass value="1,5" /><fX value="NaN" /><fY value="" /><v x="1.0" y="Infinity" z="0" /><b value="true" /><e value="FLAG_X" /><ok value="1.500000" /></a>')
  assert.deepEqual(bad, ['<fMass value="1,5">', '<fX value="NaN">', '<fY value="">', '<v y="Infinity">'])
  const fx = "fx_version 'cerulean'\ngame 'gta5'\nfiles { 'data/handling.meta' }\ndata_file 'HANDLING_FILE' 'data/handling.meta'\n"
  const r = validateExport('c.zip', zip([{ path: 'c/fxmanifest.lua', data: fx }, { path: 'c/data/handling.meta', data: '<CHandlingDataMgr><HandlingData><Item type="CHandlingData"><handlingName>X</handlingName><fMass value="1,5" /></Item></HandlingData></CHandlingDataMgr>' }, { path: 'c/stream/x.yft', data: rsc() }]), 'vehicle')
  assert.ok(r.errors.some((e) => /número inválido <fMass value="1,5">/.test(e)))
})

test('stream: tamanho pelo cabeçalho RSC7; acima de 16 MiB avisa, acima de 64 MiB bloqueia', () => {
  const big = (flags: number) => { const b = rsc(); new DataView(b.buffer).setUint32(12, flags, true); return b }
  // ss = 15 (0x200 << 15 = 16 MiB) × (s0 + s2 = 1 + 4) = 80 MiB físicos.
  assert.equal(rscMemory(big((1 << 27) | (1 << 25) | 15))!.physical, 80 * 1024 * 1024)
  const pack = (b: Uint8Array) => zip([{ path: 'c/fxmanifest.lua', data: "fx_version 'cerulean'\ngame 'gta5'\n" }, { path: 'c/stream/x.yft', data: rsc() }, { path: 'c/stream/x.ytd', data: b }])
  assert.ok(validateExport('c.zip', pack(big((1 << 27) | (1 << 25) | 15)), 'vehicle').errors.some((e) => /acima de 64 MiB/.test(e)))
  const mid = validateExport('c.zip', pack(big((1 << 26) | 15)), 'vehicle') // 32 MiB
  assert.ok(mid.warnings.some((w) => /oversized/.test(w)))
  assert.ok(!mid.errors.some((e) => /MiB/.test(e)))
})

test('arma: <Model> sem .ydr, nome fora do padrão e meta sem data_file bloqueiam', () => {
  const p = newProject()
  const m = modelName(p.weapon.code)
  const files = buildResource(p, [{ name: `${m}.ydr`, data: rsc() }, { name: `${m}.ytd`, data: rsc() }], new Map())
  const swap = (path: string, f: (t: string) => string) => files.map((x) => x.path.endsWith(path) ? { ...x, data: f(typeof x.data === 'string' ? x.data : new TextDecoder().decode(x.data)) } : x)
  const r1 = validateExport('a.zip', zip(swap('meta/weapons.meta', (t) => t.replace(`<Model>${m}</Model>`, '<Model>w_outro</Model>'))), 'weapon')
  assert.ok(r1.errors.some((e) => /<Model>w_outro<\/Model> sem stream\/w_outro\.ydr/.test(e)))
  const r2 = validateExport('a.zip', zip(swap('fxmanifest.lua', (t) => t.replace(/data_file 'WEAPONINFO_FILE'[^\n]*\n?/, ''))), 'weapon')
  assert.ok(r2.errors.some((e) => /sem data_file 'WEAPONINFO_FILE'/.test(e)))
  const r3 = validateExport('a.zip', zip(swap('meta/weapons.meta', (t) => t.replace(/<Name>WEAPON_[A-Z0-9_]+<\/Name>/, '<Name>WEAPON_arma-x</Name>'))), 'weapon')
  assert.ok(r3.errors.some((e) => /nome "WEAPON_arma-x" inválido/.test(e)))
})

test('carro: txdName sem .ytd e handlingId fora do handling.meta bloqueiam', async () => {
  const { fxmanifest } = await import('../src/modules/vehicle/armorScript.ts')
  const fx = fxmanifest([{ name: 'handling.meta', kind: 'HANDLING_FILE' }, { name: 'vehicles.meta', kind: 'VEHICLE_METADATA_FILE' }], false)
  const veh = (txd: string, hid: string) => `<CVehicleModelInfo__InitDataList><InitDatas><Item><modelName>car</modelName><txdName>${txd}</txdName><handlingId>${hid}</handlingId><gameName>CAR</gameName></Item></InitDatas></CVehicleModelInfo__InitDataList>`
  const handling = '<CHandlingDataMgr><HandlingData><Item type="CHandlingData"><handlingName>CAR</handlingName><fMass value="1500.000000" /></Item></HandlingData></CHandlingDataMgr>'
  const pack = (v: string) => zip([{ path: 'c/fxmanifest.lua', data: fx }, { path: 'c/data/handling.meta', data: handling }, { path: 'c/data/vehicles.meta', data: v }, { path: 'c/stream/car.yft', data: rsc() }, { path: 'c/stream/car_hi.yft', data: rsc() }, { path: 'c/stream/car.ytd', data: rsc() }])
  assert.deepEqual(validateExport('c.zip', pack(veh('car', 'CAR')), 'vehicle').errors, [])
  assert.ok(validateExport('c.zip', pack(veh('outra', 'CAR')), 'vehicle').errors.some((e) => /<txdName>outra<\/txdName> sem stream\/outra\.ytd/.test(e)))
  assert.ok(validateExport('c.zip', pack(veh('car', 'NAOEXISTE')), 'vehicle').errors.some((e) => /<handlingId>NAOEXISTE<\/handlingId> não existe/.test(e)))
})

test('pre-flight: sintaxe do fxmanifest, nomes repetidos e tamanho de textura', async () => {
  const { manifestSyntax, duplicateNames, textureSizeProblems } = await import('../src/core/export/integrity.ts')
  assert.deepEqual(manifestSyntax("fx_version 'cerulean'\ngame 'gta5'\nfiles {\n  'a.meta',\n}\ndata_file 'X' 'a.meta'\n-- ok"), [])
  assert.ok(manifestSyntax("fx_version 'cerulean'\ngame 'gta5\n").includes('aspas sem fechar'))
  assert.ok(manifestSyntax("fx_version 'cerulean'\nfiles {\n 'a'\n").some((p) => /chaves/.test(p)))
  assert.ok(manifestSyntax("fx_version 'cerulean'\nprint('oi')\n").some((p) => /não é uma diretiva/.test(p)))
  const enc = new TextEncoder()
  const dup = duplicateNames(new Map([
    ['a/meta/weapons.meta', enc.encode('<Item type="CWeaponInfo"><Name>WEAPON_X</Name></Item>')],
    ['b/meta/weapons.meta', enc.encode('<Item type="CWeaponInfo"><Name>weapon_x</Name></Item>')],
  ]))
  assert.ok(dup.some((d) => /WEAPON_X|weapon_x/.test(d) && /mesmo hash/.test(d)))
  assert.deepEqual(textureSizeProblems('t', 1024, 512), [])
  assert.equal(textureSizeProblems('t', 1000, 512).length, 1)
  assert.equal(textureSizeProblems('t', 4096, 4096).length, 1)
})

test('pre-flight: referência a componente (AttachPoints) não conta como nome repetido', async () => {
  const { duplicateNames } = await import('../src/core/export/integrity.ts')
  const { buildResource } = await import('../src/animator/export/resource.ts')
  const { newAttachment, newProject } = await import('../src/animator/types.ts')
  const p = newProject(); p.attachments = [newAttachment('suppressor')]
  const files = buildResource(p, [], new Map(), new Map([[p.attachments[0]!.id, [{ name: 's.ydr', data: new Uint8Array([9]) }]]]))
  const enc = new TextEncoder()
  const m = new Map(files.map((f) => [f.path, typeof f.data === 'string' ? enc.encode(f.data) : f.data] as [string, Uint8Array]))
  assert.deepEqual(duplicateNames(m), [])
  const twice = new Map([['a.meta', enc.encode('<Item type="CWeaponComponentInfo"><Name>COMPONENT_A</Name></Item><Item type="CWeaponComponentFlashLightInfo"><Name>COMPONENT_A</Name></Item>')]])
  assert.equal(duplicateNames(twice).length, 1)
})
