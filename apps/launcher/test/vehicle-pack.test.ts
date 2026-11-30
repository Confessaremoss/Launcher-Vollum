import test from 'node:test'
import assert from 'node:assert/strict'
import { fxmanifest, metaKind } from '../src/modules/vehicle/armorScript.ts'
import { modelNames, spawnProblem } from '../src/modules/vehicle/spawn.ts'

test('carro: data_file pelo conteúdo do meta, não só pelo nome do arquivo', () => {
  assert.equal(metaKind('vehicles_meucarro.meta', '<?xml version="1.0"?>\n<CVehicleModelInfo__InitDataList>'), 'VEHICLE_METADATA_FILE')
  assert.equal(metaKind('h.meta', '<CHandlingDataMgr>'), 'HANDLING_FILE')
  assert.equal(metaKind('carcols.meta', 'lixo'), 'CARCOLS_FILE')
  assert.equal(metaKind('dlctext.meta', '<CDataFileMgr__ContentsOfDataFileXml>'), null)
  const fx = fxmanifest([{ name: 'vehicles_meucarro.meta', kind: 'VEHICLE_METADATA_FILE' }, { name: 'handling.meta', kind: 'HANDLING_FILE' }, { name: 'dlctext.meta', kind: null }], false)
  assert.match(fx, /data_file 'VEHICLE_METADATA_FILE' 'data\/vehicles_meucarro\.meta'/)
  assert.ok(fx.indexOf('HANDLING_FILE') < fx.indexOf('VEHICLE_METADATA_FILE'))
  assert.match(fx, /'data\/dlctext\.meta',/)
})

test('carro: spawn exige modelName igual ao .yft quando há vehicles.meta', () => {
  const xml = '<CVehicleModelInfo__InitDataList><InitDatas><Item><modelName> MeuCarro </modelName></Item></InitDatas></CVehicleModelInfo__InitDataList>'
  assert.deepEqual(modelNames(xml), ['meucarro'])
  assert.equal(spawnProblem({ name: 'meucarro' }, [{ kind: 'VEHICLE_METADATA_FILE', text: xml }]), null)
  assert.match(spawnProblem({ name: 'outro' }, [{ kind: 'VEHICLE_METADATA_FILE', text: xml }]) ?? '', /não spawna/)
  assert.equal(spawnProblem({ name: 'adder' }, []), null)
})
