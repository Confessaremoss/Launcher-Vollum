import test from 'node:test'
import assert from 'node:assert/strict'
import { coverage, coverageText, diffuseOf, mergeTextures, wrapUvTriangles } from '../src/modules/vehicle/textureSources.ts'

const tex = (name: string, extra: object = {}) => ({ name, width: 512, height: 512, format: 'DXT5', levels: 1, png: `${name}.png`, dds: null, ...extra })

test('texturas: junta todos os dicionários, +hi vence, e registra falhas', () => {
  const { textures, log } = mergeTextures([
    { source: 'carro+hi.ytd', list: [tex('carro_body')] },
    { source: 'carro.ytd', list: [tex('carro_body'), tex('carro_interior')] },
    { source: 'carro.yft (embutidas)', list: [tex('carro_lights', { error: 'formato A8 não decodificado' })] },
    { source: 'mods.ytd', list: null, error: 'sidecar caiu' },
  ])
  assert.deepEqual(textures.map((t) => `${t.name}@${t.source}#${t.index}`), ['carro_body@carro+hi.ytd#0', 'carro_interior@carro.ytd#1', 'carro_lights@carro.yft (embutidas)#0'])
  assert.ok(log.some((l) => /carro_lights: formato A8 não decodificado/.test(l)))
  assert.ok(log.some((l) => /mods\.ytd: não foi lido \(sidecar caiu\)/.test(l)))
})

test('texturas: difusa pelo DiffuseSampler do shader, não pela ordem da lista', () => {
  assert.equal(diffuseOf({ samplers: { BumpSampler: 'body_n', DiffuseSampler: 'Body_D' }, textures: ['body_n', 'body_d'] }), 'body_d')
  assert.equal(diffuseOf({ samplers: { DiffuseSampler2: 'livery_sign_1' }, textures: ['livery_sign_1'] }), 'livery_sign_1')
  assert.equal(diffuseOf({ textures: ['dash_n', 'dash'] }), 'dash')
  assert.equal(diffuseOf({ textures: [] }), null)
})

test('texturas: cobertura separa o que falta no pacote do que é do jogo (vehshare)', () => {
  const parts = [
    { samplers: { DiffuseSampler: 'carro_body' }, textures: ['carro_body'] },
    { samplers: { DiffuseSampler: 'vehicle_generic_smallspecmap' }, textures: ['vehicle_generic_smallspecmap'] },
    { samplers: { DiffuseSampler: 'carro_badges' }, textures: ['carro_badges'] },
    { textures: [] },
  ]
  const c = coverage(parts, ['CARRO_BODY'])
  assert.equal(c.textured, 1)
  assert.equal(c.noTexture, 1)
  assert.deepEqual([...c.missing.keys()].sort(), ['carro_badges', 'vehicle_generic_smallspecmap'])
  const text = coverageText(c)
  assert.match(text, /1\/3 malhas com textura/)
  assert.match(text, /faltam no pacote: carro_badges/)
  assert.match(text, /vehshare\.ytd.*vehicle_generic_smallspecmap/)
})

test('UV: triângulo repetido fora de 0–1 volta para o quadrado sem inverter V', () => {
  const out = wrapUvTriangles([1.1, 2.2, 1.3, 2.2, 1.1, 2.4, -0.9, 0.1, -0.7, 0.1, -0.9, 0.3])
  const r = [...out].map((x) => Math.round(x * 100) / 100)
  assert.deepEqual(r, [0.1, 0.2, 0.3, 0.2, 0.1, 0.4, 0.1, 0.1, 0.3, 0.1, 0.1, 0.3])
  // Dentro de 0–1: não mexe.
  assert.deepEqual([...wrapUvTriangles([0.2, 0.3, 0.4, 0.3, 0.2, 0.5])].map((x) => Math.round(x * 100) / 100), [0.2, 0.3, 0.4, 0.3, 0.2, 0.5])
  // NaN não vira linha no canvas.
  assert.deepEqual([...wrapUvTriangles([Number.NaN, 0, 0, 0, 0, 0])], [0, 0, 0, 0, 0, 0])
})

test('Texture Studio: lista nomes pedidos pelo shader mesmo sem imagem, com o motivo', async () => {
  const { buildSlots } = await import('../src/modules/vehicle/textureSources.ts')
  const view = [{ ...tex('carro_body'), source: 'carro.ytd', index: 0 }, { ...tex('carro_extra'), source: 'carro.ytd', index: 1 }]
  const parts: Array<{ samplers?: Record<string, string>; textures: string[] }> = [
    { samplers: { DiffuseSampler: 'carro_body', DiffuseSampler2: 'carro_sign_1' }, textures: ['carro_body', 'carro_sign_1'] },
    { samplers: { DiffuseSampler: 'vehicle_generic_smallspecmap' }, textures: ['vehicle_generic_smallspecmap'] },
  ]
  const slots = buildSlots(parts, view)
  const by = new Map(slots.map((x) => [x.name.toLowerCase(), x]))
  assert.equal(by.get('carro_body')?.tex?.source, 'carro.ytd')
  assert.equal(by.get('carro_body')?.meshes, 1)
  assert.equal(by.get('carro_sign_1')?.tex, null)
  assert.match(by.get('carro_sign_1')?.reason ?? '', /não está em nenhum \.ytd/)
  assert.match(by.get('vehicle_generic_smallspecmap')?.reason ?? '', /vehshare/)
  assert.equal(by.get('carro_extra')?.meshes, 0)
  // Sem nenhuma textura lida: a lista ainda tem os nomes do shader (o UV fica acessível).
  assert.equal(buildSlots(parts, []).length, 3)
  // Em uso vem antes de não usada.
  assert.equal(slots[slots.length - 1]!.name, 'carro_extra')
})
