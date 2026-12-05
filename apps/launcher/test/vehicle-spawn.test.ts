import { test } from 'node:test'
import assert from 'node:assert/strict'
import { badNumbers, normalizeMetaNumbers, packProblems, vehicleEntries, xmlProblem } from '../src/modules/vehicle/spawn.ts'

const vehicles = (model: string, txd: string, handling: string) => `<?xml version="1.0" encoding="UTF-8"?>
<CVehicleModelInfo__InitDataList>
  <InitDatas>
    <Item>
      <modelName>${model}</modelName>
      <txdName>${txd}</txdName>
      <handlingId>${handling}</handlingId>
      <gameName>${model.toUpperCase()}</gameName>
      <wheelScale value="0.250000" />
    </Item>
  </InitDatas>
</CVehicleModelInfo__InitDataList>`
const handling = (name: string, mass = '1500.000000') => `<CHandlingDataMgr><HandlingData><Item type="CHandlingData"><handlingName>${name}</handlingName><fMass value="${mass}" /></Item></HandlingData></CHandlingDataMgr>`

test('spawn: nome = modelName = .yft, txdName = .ytd, handlingId = handlingName → sem problema', () => {
  const p = packProblems({ name: 'meucarro' }, ['meucarro.yft', 'meucarro_hi.yft', 'meucarro.ytd'], [
    { name: 'vehicles.meta', kind: 'VEHICLE_METADATA_FILE', text: vehicles('meucarro', 'meucarro', 'MEUCARRO') },
    { name: 'handling.meta', kind: 'HANDLING_FILE', text: handling('MEUCARRO') },
  ])
  assert.deepEqual(p, [])
})

test('spawn: cada ligação quebrada vira erro com o nome do que falta', () => {
  const p = packProblems({ name: 'meucarro' }, ['meucarro.yft'], [
    { name: 'vehicles.meta', kind: 'VEHICLE_METADATA_FILE', text: vehicles('meucarro', 'meucarro_tex', 'OUTRO') },
    { name: 'handling.meta', kind: 'HANDLING_FILE', text: handling('MEUCARRO') },
  ])
  assert.ok(p.some((x) => /txdName>meucarro_tex<\/txdName> sem stream\/meucarro_tex\.ytd/.test(x)))
  assert.ok(p.some((x) => /handlingId>OUTRO<\/handlingId> não existe/.test(x)))
  const q = packProblems({ name: 'meucarro' }, ['outro.yft'], [{ name: 'vehicles.meta', kind: 'VEHICLE_METADATA_FILE', text: vehicles('meucarro', 'vehshare', 'X') }])
  assert.ok(q.some((x) => /falta stream\/meucarro\.yft/.test(x)))
  assert.ok(!q.some((x) => /txdName/.test(x)), 'vehshare é do jogo')
  assert.ok(!q.some((x) => /handlingId/.test(x)), 'sem handling no pacote = handling do jogo')
})

test('spawn: vírgula decimal vira ponto; vazio, NaN e XML quebrado bloqueiam', () => {
  assert.equal(normalizeMetaNumbers('<fMass value="1500,5" /><v x="-0,25" y="1" z="2,0" />'), '<fMass value="1500.5" /><v x="-0.25" y="1" z="2.0" />')
  assert.deepEqual(badNumbers('<a value="1.0" /><b value="" /><c value="NaN" /><d value="1,2,3" /><e value="true" /><f value="VEH_X" />'), ['<b value="">', '<c value="NaN">', '<d value="1,2,3">'])
  assert.equal(xmlProblem('<a><b></a>'), '</a> fecha <b>')
  assert.equal(xmlProblem('<?xml version="1.0"?><a><b /><!-- <x> --></a>'), null)
  const p = packProblems({ name: 'meucarro' }, ['meucarro.yft', 'meucarro.ytd'], [
    { name: 'vehicles.meta', kind: 'VEHICLE_METADATA_FILE', text: vehicles('meucarro', 'meucarro', 'MEUCARRO') },
    { name: 'handling.meta', kind: 'HANDLING_FILE', text: handling('MEUCARRO', 'NaN') },
  ])
  assert.ok(p.some((x) => /handling\.meta: número vazio ou inválido/.test(x)))
})

test('spawn: vários carros no mesmo vehicles.meta', () => {
  const xml = vehicles('a', 'a', 'A').replace('</InitDatas>', '<Item><modelName>b</modelName><txdName>b</txdName><handlingId>B</handlingId></Item></InitDatas>')
  assert.deepEqual(vehicleEntries(xml), [{ model: 'a', txd: 'a', handling: 'a' }, { model: 'b', txd: 'b', handling: 'b' }])
})
