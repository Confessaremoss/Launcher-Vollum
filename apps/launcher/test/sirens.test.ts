import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyColorPair, buildCarcols, buildCarvariations, carcolsIds, initialSetup, isOn, mirrorPatch, moves, patchVehiclesAudio, sirenSlot, sequencer, suggestId, validate } from '../src/modules/vehicle/sirens/model.ts'

test('sirene: slot pelo osso e ID sugerido fora dos originais', () => {
  assert.equal(sirenSlot('siren1'), 1)
  assert.equal(sirenSlot('SIREN20'), 20)
  assert.equal(sirenSlot('siren21'), null)
  assert.equal(sirenSlot('siren_glass1'), null)
  const id = suggestId('vellumpd')
  assert.ok(id >= 100 && id <= 254)
  assert.equal(suggestId('vellumpd'), id, 'estável')
})

test('sirene: padrões A/B são complementares no alternado e o preview segue o BPM', () => {
  assert.equal((sequencer('alternado', 'A') | sequencer('alternado', 'B')) >>> 0, 0xffffffff)
  assert.equal(sequencer('alternado', 'A') & sequencer('alternado', 'B'), 0)
  const c = initialSetup('pd', [1, 2])
  const a = c.sirens[0]!
  // 600 BPM = 10 passos/s; alternado A aceso nos 16 primeiros passos.
  assert.equal(isOn(a, 600, 0), true)
  assert.equal(isOn(a, 600, 1.65), false)
  assert.equal(isOn({ ...a, enabled: false }, 600, 0), false)
})

test('carcols: 20 slots, ID, cor e flash; preserva o arquivo existente e troca só o mesmo ID', () => {
  const c = initialSetup('pd', [1, 2, 3])
  c.id = 180
  c.sirens[0] = { ...c.sirens[0]!, color: '#ffa000' }
  const xml = buildCarcols(c, null)
  assert.equal((xml.match(/<rotation>/g) ?? []).length, 20)
  assert.match(xml, /<id value="180"\/>/)
  assert.match(xml, /<color value="0xFFFFA000"\/>/)
  assert.match(xml, /<sequencerBpm value="600"\/>/)
  assert.deepEqual(carcolsIds(xml), [180])
  const existing = `<CVehicleModelInfoVarGlobal>\n  <Kits><Item><kitName>meu_kit</kitName></Item></Kits>\n  <Sirens>\n    <Item>\n      <id value="180"/>\n      <sirens><Item><light value="true"/></Item></sirens>\n    </Item>\n    <Item>\n      <id value="77"/>\n      <sirens><Item><light value="true"/></Item></sirens>\n    </Item>\n  </Sirens>\n</CVehicleModelInfoVarGlobal>`
  const merged = buildCarcols(c, existing)
  assert.match(merged, /meu_kit/, 'mantém os kits')
  assert.deepEqual(carcolsIds(merged).sort((x, y) => x - y), [77, 180])
  assert.equal((merged.match(/<id value="180"\/>/g) ?? []).length, 1, 'o item antigo com o mesmo ID saiu')
})

test('carvariations: troca ou insere sirenSettings no modelo certo; sem arquivo gera um mínimo', () => {
  const base = `<CVehicleModelInfoVariation>\n  <variationData>\n    <Item>\n      <modelName>outro</modelName>\n      <colors><Item><liveries/></Item></colors>\n      <sirenSettings value="5"/>\n    </Item>\n    <Item>\n      <modelName>pd</modelName>\n      <colors><Item><liveries/></Item></colors>\n      <sirenSettings value="12"/>\n    </Item>\n  </variationData>\n</CVehicleModelInfoVariation>`
  const r = buildCarvariations('pd', 200, base)
  assert.match(r.xml, /<modelName>pd<\/modelName>[\s\S]*<sirenSettings value="200"\/>/)
  assert.match(r.xml, /<modelName>outro<\/modelName>[\s\S]*?<sirenSettings value="5"\/>/, 'o outro modelo não muda')
  const noTag = buildCarvariations('pd', 201, base.replace('<sirenSettings value="12"/>', ''))
  assert.match(noTag.xml, /<sirenSettings value="201"\/>/)
  const fresh = buildCarvariations('pd', 202, null)
  assert.equal(fresh.created, true)
  assert.match(fresh.xml, /<modelName>pd<\/modelName>[\s\S]*<sirenSettings value="202"\/>/)
})

test('vehicles.meta: troca o banco de som só do modelo; validação bloqueia o que falta', () => {
  const v = `<Item><modelName>pd</modelName><audioNameHash>SULTAN</audioNameHash></Item>`
  assert.equal(patchVehiclesAudio('pd', 'POLICE3', v), `<Item><modelName>pd</modelName><audioNameHash>POLICE3</audioNameHash></Item>`)
  assert.equal(patchVehiclesAudio('xx', 'POLICE3', v), null)
  const c = initialSetup('pd', [])
  const blocking = validate(c, [], []).filter((x) => x.blocking && !x.ok).map((x) => x.label)
  assert.ok(blocking.includes('Ossos de sirene') && blocking.includes('Sirenes ligadas'))
  const ok = initialSetup('pd', [1, 2])
  assert.deepEqual(validate(ok, [1, 2], []).filter((x) => x.blocking && !x.ok), [])
  ok.sirens[2] = { ...ok.sirens[2]!, enabled: true }
  assert.ok(validate(ok, [1, 2], []).some((x) => x.label === 'Sirenes com osso' && !x.ok))
})

test('movimento de osso só para sirenes ligadas com deslocamento', () => {
  const c = initialSetup('pd', [1, 2])
  c.sirens[0] = { ...c.sirens[0]!, dz: 0.1 }
  c.sirens[1] = { ...c.sirens[1]!, dx: 0 }
  assert.deepEqual(moves(c), [{ name: 'siren1', dx: 0, dy: 0, dz: 0.1, rx: 0, ry: 0, rz: 0 }])
})

test('controlador: giroflex segue a fase do tom; Piercer pisca no ritmo dividido; sem tom 2 Hz', async () => {
  const { flashState, TONES } = await import('../src/modules/vehicle/sirens/audio.ts')
  assert.deepEqual(flashState(0.1, TONES.wail.hz, 0), { a: true, b: false })
  assert.deepEqual(flashState(0.7, TONES.yelp.hz, 0), { a: false, b: true })
  // Piercer (11/s) → 5,5/s visível.
  assert.deepEqual(flashState(0.99, TONES.piercer.hz, 0.01), { a: true, b: false })
  assert.deepEqual(flashState(0, 0, 0.3), { a: false, b: true })
  assert.ok(TONES.hilo.shape === 'square' && TONES.wail.hz < TONES.yelp.hz && TONES.yelp.hz < TONES.piercer.hz)
})

test('sirene (vídeo): padrões novos viram sequencer real no carcols', () => {
  // Todas juntas: A e B iguais. Quádruplo: 4 flashes por metade, A e B sem sobrepor.
  assert.equal(sequencer('juntas', 'A'), sequencer('juntas', 'B'))
  assert.equal(sequencer('quadruplo', 'A') & sequencer('quadruplo', 'B'), 0)
  assert.equal(sequencer('quadruplo', 'A').toString(2).split('').filter((b) => b === '1').length, 8)
  // Varredura: mesma janela, 2 passos de defasagem por slot.
  assert.equal(sequencer('varredura', 'A', 1), 0xf0000000)
  assert.equal(sequencer('varredura', 'A', 2), 0x3c000000)
  assert.equal(sequencer('varredura', 'B', 2), sequencer('varredura', 'A', 2))
  const c = initialSetup('pd', [1, 2])
  c.sirens[1] = { ...c.sirens[1]!, pattern: 'varredura' }
  assert.match(buildCarcols(c, null), new RegExp(`<sequencer value="${0x3c000000}"/>`))
})

test('sirene (vídeo): brilho de todas as luzes multiplica a intensidade e é validado', () => {
  const c = { ...initialSetup('pd', [1]), brightness: 50 }
  assert.match(buildCarcols(c, null), /<intensity value="0\.50000000"\/>/)
  const bad = validate({ ...c, brightness: 5 }, [1], [])
  assert.equal(bad.find((x) => x.label === 'Brilho')?.ok, false)
  assert.equal(validate(c, [1], []).find((x) => x.label === 'Brilho')?.ok, true)
})

test('sirene (vídeo): par de cores pinta grupo A e B só nas ligadas', () => {
  const c = initialSetup('pd', [1, 2])
  const p = applyColorPair(c, '#ffa000', '#ffffff')
  assert.equal(p.sirens[0]!.color, '#ffa000') // siren1 = grupo A
  assert.equal(p.sirens[1]!.color, '#ffffff') // siren2 = grupo B
  assert.equal(p.sirens[2]!.color, c.sirens[2]!.color, 'desligada não muda')
})

test('sirene (vídeo): copiar para o outro lado espelha no eixo X do GTA', () => {
  const src = { ...initialSetup('pd', [1, 2]).sirens[0]!, dx: 0.1, dy: 0.2, dz: 0.05, ry: 10, rz: 15, color: '#00ff40' }
  // Preview Y-up: [x, cima, -frente]. Origem: X=0.6+0.1, frente=-(-1.2)+0.2=1.4, cima=0.9+0.05.
  const p = mirrorPatch(src, [0.6, 0.9, -1.2], [-0.5, 0.8, -1.0])
  // Destino tem que cair em X=-0.7, frente=1.4, cima=0.95.
  assert.equal(-0.5 + p.dx!, -0.7)
  assert.equal(Math.round((1.0 + p.dy!) * 1000) / 1000, 1.4)
  assert.equal(Math.round((0.8 + p.dz!) * 1000) / 1000, 0.95)
  assert.equal(p.ry, -10)
  assert.equal(p.rz, -15)
  assert.equal(p.color, '#00ff40')
  assert.equal(p.enabled, true)
})
