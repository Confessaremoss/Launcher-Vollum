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
  // Sem o .ytyp gerado o export para (antes o efeito caía na imagem 2D sem avisar).
  assert.throws(() => buildResource(p, [], new Map(), new Map(), new Map(), ydr), /não foi convertido para \.ydr/)
  const model = 'w_vl_teste_fx1'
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
  assert.match(out, /local TRAIL_MAX = 24/)
  assert.match(out, /catmull\(a, b, c, d, k \/ sub\)/)
  assert.match(out, /SetBackfaceculling\(false\)/)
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

test('mira/posição: CWeaponInfo leva câmera, offsets e IK da arma base, sem os AttachPoints dela', () => {
  const p = newProject()
  p.weapon.code = 'WEAPON_TESTE'
  p.weapon.fullAuto = false
  const base = `<Item type="CWeaponInfo">
          <Name>WEAPON_CARBINERIFLE</Name>
          <Model>w_ar_carbinerifle</Model>
          <!-- comentário -->
          <AimingInfo ref="RIFLE_LO_BASE_STRAFE" />
          <FirstPersonScopeOffset x="0.000000" y="-0.012" z="-0.0175" />
          <AimOffsetMin x="0.25" y="0.2" z="0.6" />
          <CameraHash>DEFAULT_THIRD_PERSON_PED_AIM_CAMERA</CameraHash>
          <IkRecoilDisplacement value="0.01" />
          <MovementModeConditionalIdle>MMI_2Handed</MovementModeConditionalIdle>
          <AttachPoints>
            <Item>
              <AttachBone>WAPClip</AttachBone>
              <Components><Item><Name>COMPONENT_CARBINERIFLE_CLIP_01</Name><Default value="true" /></Item></Components>
            </Item>
          </AttachPoints>
          <WeaponFlags>CarriedInHand Gun Automatic TwoHanded</WeaponFlags>
        </Item>`
  const meta = weaponsMeta(p, base)
  for (const s of ['<FirstPersonScopeOffset x="0.000000" y="-0.012" z="-0.0175" />', '<AimOffsetMin', '<CameraHash>DEFAULT_THIRD_PERSON_PED_AIM_CAMERA</CameraHash>', '<IkRecoilDisplacement value="0.01" />', '<AimingInfo ref="RIFLE_LO_BASE_STRAFE" />']) assert.ok(meta.includes(s), s)
  assert.doesNotMatch(meta, /COMPONENT_CARBINERIFLE_CLIP_01/)
  assert.doesNotMatch(meta, /<Name>WEAPON_CARBINERIFLE<\/Name>|w_ar_carbinerifle/)
  assert.match(meta, /<WeaponFlags>CarriedInHand Gun TwoHanded<\/WeaponFlags>/)
  assert.equal((meta.match(/<AimingInfo /g) ?? []).length, 1)
  assert.equal((meta.match(/<MovementModeConditionalIdle>/g) ?? []).length, 1)
  assert.equal((meta.match(/<Name>WEAPON_TESTE<\/Name>/g) ?? []).length, 1)
})

test('timeline e objeto 3D: rotação por quatérnio nos eixos da arma (SetEntityMatrix), posição a partir da origem da arma', async () => {
  const { clientLua, quatGta, barrelGta } = await import('../src/animator/export/resource.ts')
  const { newAttachment } = await import('../src/animator/types.ts')
  // 90° no Y da prévia (Y cima) = 90° no Z do GTA.
  const q = quatGta([0, 90, 0])
  assert.ok(Math.abs(q[2] - Math.SQRT1_2) < 1e-6 && Math.abs(q[3] - Math.SQRT1_2) < 1e-6 && Math.abs(q[0]) < 1e-9 && Math.abs(q[1]) < 1e-9)
  const p = newProject()
  p.weapon.barrel = 'x'; p.weapon.barrelFlip = false
  assert.deepEqual(barrelGta(p), [1, 0, 0])
  const a = newAttachment('suppressor')
  a.at = [0.3, 0, 0]
  p.attachments = [a]
  p.timeline = { fps: 30, frames: 60, loop: true, tracks: [{ target: `attach:${a.id}`, keys: [{ frame: 0, pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1], ease: 'linear' }, { frame: 30, pos: [0, 0, 0], rot: [0, 90, 0], scale: [1, 1, 1], ease: 'linear' }] }] } as never
  const e = newEffect('pictures')
  p.effects = [e]
  const lua = clientLua(p, new Map([[e.id, 'w_vl_x_fx1']]))
  assert.match(lua, /q = vec4\(/)
  assert.match(lua, /place\(obj, weapon, toWorld\(weapon, pos\), q\)/)
  assert.match(lua, /SetEntityMatrix\(obj, /)
  assert.doesNotMatch(lua, /SetEntityRotation\(obj, wr\.x \+ rot\.x/)
  assert.doesNotMatch(lua, /GetWorldPositionOfEntityBone\(weapon, bone\)\s+or GetEntityCoords\(weapon\)\s+local fwd/)
  assert.match(lua, /local BARREL = vec3\(1, 0, 0\)/)
})

test('peças animadas viram prop próprio (.ydr + .ytyp + DLC_ITYP_REQUEST) com a mesma conta da prévia', async () => {
  const { clientLua, streamName } = await import('../src/animator/export/resource.ts')
  const p = newProject()
  p.weapon.code = 'WEAPON_TESTE'
  p.parts = [{ mesh: 'malha_2', pivotPreset: 'custom', pivot: [0.1, 0.2, 0.3], motions: [{ id: 'm1', kind: 'spin', axis: 'y', flip: false, speed: 90, amount: 0, plays: 'always' }], glow: null }] as never
  const part = { mesh: 'malha_2', model: 'w_vl_teste_pt1', ydr: new Uint8Array([1]), ytyp: new Uint8Array([2]), pivot: [0.1, 0.2, 0.3] as [number, number, number] }
  const files = buildResource(p, [], new Map(), new Map(), new Map(), new Map(), new Map(), null, [part])
  const paths = files.map((f) => f.path)
  assert.ok(paths.some((x) => x.endsWith('stream/w_vl_teste_pt1.ydr')) && paths.some((x) => x.endsWith('stream/w_vl_teste_pt1.ytyp')))
  assert.match(String(files.find((f) => f.path.endsWith('fxmanifest.lua'))!.data), /DLC_ITYP_REQUEST' 'stream\/w_vl_teste_pt1\.ytyp'/)
  const lua = clientLua(p, new Map(), [part])
  // pivô (x, y, z) da prévia → (x, -z, y) no GTA; eixo y da prévia = Z do GTA.
  assert.match(lua, /model = `w_vl_teste_pt1`, pivot = vec3\(0\.1, -0\.3, 0\.2\)/)
  assert.match(lua, /kind = "spin", axis = vec3\(0, 0, 1\)/)
  assert.match(lua, /place\(obj, weapon, toWorld\(weapon, x\.pivot \+ d - qrot\(q, x\.pivot\)\), q\)/)
  assert.equal(streamName('w_ar_x+hi.ytd', 'WEAPON_TESTE'), 'w_vl_teste+hi.ytd')
  assert.equal(streamName('w_ar_x.ytd', 'WEAPON_TESTE'), 'w_vl_teste.ytd')
})
