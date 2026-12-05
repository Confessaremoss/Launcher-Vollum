import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crc32, zip } from '../src/animator/export/zip.ts'
import { buildResource, modelName, streamName, toGta, weaponCode, weaponsMeta } from '../src/animator/export/resource.ts'
import { newEffect, newProject } from '../src/animator/types.ts'

test('crc32 bate com o valor conhecido', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926)
})

test('zip tem assinaturas e a quantidade certa de arquivos', () => {
  const z = zip([{ path: 'a/b.txt', data: 'oi' }, { path: 'c.bin', data: new Uint8Array([1, 2, 3]) }])
  const v = new DataView(z.buffer)
  assert.equal(v.getUint32(0, true), 0x04034b50)
  const end = z.length - 22
  assert.equal(v.getUint32(end, true), 0x06054b50)
  assert.equal(v.getUint16(end + 10, true), 2)
})

test('código e nomes da arma são sempre válidos', () => {
  assert.equal(weaponCode('minha arma!'), 'WEAPON_MINHAARMA')
  assert.equal(weaponCode('WEAPON_G36'), 'WEAPON_G36')
  assert.equal(modelName('WEAPON_G36'), 'w_vl_g36')
  assert.equal(streamName('w_ar_g36_hi.YDR', 'WEAPON_G36'), 'w_vl_g36_hi.ydr')
  assert.equal(streamName('qualquer.ytd', 'WEAPON_G36'), 'w_vl_g36.ytd')
  assert.equal(streamName('foto.png', 'WEAPON_G36'), null)
})

test('glTF Y-up vira GTA Z-up', () => {
  assert.deepEqual(toGta([1, 2, 3]), [1, -3, 2])
})

test('weapons.meta usa os valores da aba Arma', () => {
  const p = newProject()
  p.weapon.code = 'WEAPON_G36'
  p.weapon.damage = 40
  p.weapon.fireRate = 10
  const m = weaponsMeta(p)
  assert.match(m, /<Name>WEAPON_G36<\/Name>/)
  assert.match(m, /<Model>w_vl_g36<\/Model>/)
  assert.match(m, /<Damage value="40" \/>/)
  assert.match(m, /<TimeBetweenShots value="0.1" \/>/)
  assert.match(m, /Automatic/)
})

test('resource tem manifest, metas, script, imagens e stream', () => {
  const p = newProject()
  p.weapon.code = 'WEAPON_G36'
  p.effects.push(newEffect('pictures'), newEffect('tracers'))
  const files = buildResource(p, [{ name: 'w_vl_g36.ydr', data: new Uint8Array([1]) }], new Map([['fx_x', new Uint8Array([2])]]))
  const paths = files.map((f) => f.path)
  for (const f of ['fxmanifest.lua', 'meta/weapons.meta', 'meta/weaponarchetypes.meta', 'meta/weaponanimations.meta', 'client/vellum_fx.lua', 'fx/fx_x.png', 'stream/w_vl_g36.ydr'])
    assert.ok(paths.includes(`vellum_g36/${f}`), f)
  const manifest = String(files.find((f) => f.path.endsWith('fxmanifest.lua'))!.data)
  assert.match(manifest, /data_file 'WEAPONINFO_FILE' 'meta\/weapons.meta'/)
  const luaFile = String(files.find((f) => f.path.endsWith('vellum_fx.lua'))!.data)
  assert.match(luaFile, /kind = "tracers"/)
})

test('anexos viram componentes com osso, modelo e stream próprios', async () => {
  const { newAttachment } = await import('../src/animator/types.ts')
  const { componentsMeta, fxmanifest: fx } = await import('../src/animator/export/resource.ts')
  const p = newProject()
  p.weapon.code = 'WEAPON_G36'
  p.attachments = [newAttachment('suppressor')]
  const files = buildResource(p, [], new Map(), new Map([[p.attachments[0]!.id, [{ name: 'silenciador.ydr', data: new Uint8Array([9]) }]]]))
  assert.ok(files.some((f) => f.path === 'vellum_g36/stream/w_vl_g36_c1.ydr'))
  assert.match(componentsMeta(p), /<AttachBone>WAPSupp<\/AttachBone>/)
  assert.match(weaponsMeta(p), /<Name>COMPONENT_G36_1<\/Name>/)
  assert.match(fx(p, false), /WEAPONCOMPONENTSINFO_FILE/)
})

test('timeline vira objeto animado no client.lua e sai da lista de componentes', async () => {
  const { clientLua, timelineLua } = await import('../src/animator/export/resource.ts')
  const { newAttachment } = await import('../src/animator/types.ts')
  const { newKey } = await import('../src/animator/timeline.ts')
  const p = newProject()
  p.weapon.code = 'WEAPON_TESTE'
  const a = newAttachment('suppressor')
  p.attachments = [a]
  assert.equal(timelineLua(p), '')
  p.timeline = { fps: 24, frames: 48, loop: true, tracks: [{ target: `attach:${a.id}`, keys: [newKey(0), { ...newKey(24), pos: [0, 0.1, 0], ease: 'linear' }] }] }
  const out = clientLua(p)
  assert.match(out, /local TIMELINE = \{ fps = 24, frames = 48, loop = true \}/)
  assert.match(out, /AttachEntityToEntity/)
  assert.match(out, /f = 24, p = vec3\(0, 0, 0\.1\)/)
  assert.match(out, /local COMPONENTS = \{  \}/)
})

test('unzip lê o que o zip grava', async () => {
  const { unzip } = await import('../src/animator/export/zip.ts')
  const files = unzip(zip([{ path: 'a/b.txt', data: 'oi' }, { path: 'c.bin', data: new Uint8Array([1, 2, 3]) }]))
  assert.equal(new TextDecoder().decode(files.get('a/b.txt')), 'oi')
  assert.deepEqual([...files.get('c.bin')!], [1, 2, 3])
})

test('objeto 3D .ydr do efeito vai para o stream como prop (.ytyp + DLC_ITYP_REQUEST), fora do weaponarchetypes', async () => {
  const p = newProject()
  p.weapon.code = 'WEAPON_TESTE'
  const e = newEffect('pictures')
  if (e.kind !== 'pictures') throw new Error()
  e.model = 'caveira.ydr'
  p.effects = [e]
  const ydr = new Map([[e.id, new Uint8Array([9])]])
  // Sem o .ytyp gerado o objeto não entra (nunca vai registrado como modelo de arma).
  const bare = buildResource(p, [], new Map(), new Map(), new Map(), ydr)
  assert.ok(!bare.some((f) => /_fx1\.ydr$/.test(f.path)))
  const model = bare.length ? 'w_vl_teste_fx1' : ''
  const files = buildResource(p, [], new Map(), new Map(), new Map(), ydr, new Map([[model, new Uint8Array([7])]]))
  const paths = files.map((f) => f.path)
  assert.ok(paths.some((x) => /stream\/.*_fx1\.ydr$/.test(x)) && paths.some((x) => /stream\/.*_fx1\.ytyp$/.test(x)))
  const lua = String(files.find((f) => f.path.endsWith('vellum_fx.lua'))!.data)
  assert.match(lua, /model = `[a-z0-9_]+_fx1`/)
  assert.doesNotMatch(String(files.find((f) => f.path.endsWith('weaponarchetypes.meta'))!.data), /_fx1/)
  assert.match(String(files.find((f) => f.path.endsWith('fxmanifest.lua'))!.data), /data_file 'DLC_ITYP_REQUEST' 'stream\/w_vl_teste_fx1\.ytyp'/)
})

test('efeitos: rastro com limite de pontos e objetos 3D apagados ao largar/parar', async () => {
  const { clientLua } = await import('../src/animator/export/resource.ts')
  const p = newProject()
  p.effects = [newEffect('trail'), newEffect('pictures')]
  const out = clientLua(p, new Map([[p.effects[1]!.id, 'w_vl_teste_fx1']]))
  assert.match(out, /local TRAIL_MAX = 40/)
  assert.match(out, /#list > TRAIL_MAX/)
  assert.match(out, /for ped in pairs\(state\) do if not active\[ped\] then clearState\(ped\) end end/)
  assert.match(out, /AddEventHandler\('onResourceStop'[\s\S]*clearState\(ped\)/)
  assert.match(out, /IsModelValid\(e\.model\)/)
})

test('crash ao puxar: componente só com modelo carregado, sem Default automático, nada preso ao objeto da arma', async () => {
  const { clientLua, weaponsMeta } = await import('../src/animator/export/resource.ts')
  const { newAttachment } = await import('../src/animator/types.ts')
  const p = newProject()
  p.attachments = [newAttachment('suppressor')]
  const lua = clientLua(p)
  for (const s of ['DoesWeaponTakeWeaponComponent(WEAPON, c)', 'GetWeaponComponentTypeModel(c)', 'IsModelInCdimage(model)', 'HasModelLoaded(model)', "GetConvarInt('vellum_fx', 1)", "RegisterCommand('vellumfx'"]) assert.ok(lua.includes(s), s)
  assert.doesNotMatch(lua, /AttachEntityToEntity\(/)
  assert.doesNotMatch(lua, /GiveWeaponComponentToPed\(ped, WEAPON, c\) end/)
  assert.match(weaponsMeta(p), /<Default value="false" \/>/)
  assert.doesNotMatch(weaponsMeta(p), /<Default value="true" \/>/)
})
