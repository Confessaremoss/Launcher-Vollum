import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { nameMeshes, sceneToObj } from '../src/modules/packs/sceneExport.ts'
import { objMeshes } from '../src/modules/packs/obj.ts'

test('cena (glb/fbx/ydd) → .obj: nomes únicos, um usemtl por material, malha oculta fora, V do glTF invertido', () => {
  const root = new THREE.Group()
  const geo = new THREE.BoxGeometry(0.2, 0.2, 0.2) // 6 grupos de material, 12 triângulos
  const mats = [0, 1, 2, 3, 4, 5].map((i) => Object.assign(new THREE.MeshStandardMaterial(), { name: i % 2 ? 'olho' : 'pelo' }))
  const a = new THREE.Mesh(geo, mats); a.name = 'corpo'
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), new THREE.MeshStandardMaterial({ name: 'laco' })); b.name = 'corpo'
  b.position.set(0, 0.3, 0)
  root.add(a, b)
  root.scale.setScalar(5) // transformação da raiz (prévia) não vai para o arquivo
  assert.deepEqual(nameMeshes(root).map((m) => m.name), ['corpo', 'corpo_2'])
  const r = sceneToObj(root, [], true)
  const meshes = objMeshes(r.text)
  assert.deepEqual(meshes.map((m) => [m.name, m.material, m.triangles]), [['corpo', 'pelo', 6], ['corpo', 'olho', 6], ['corpo_2', 'laco', 12]])
  assert.deepEqual(r.materials.map((m) => m.name).sort(), ['laco', 'olho', 'pelo'])
  const ys = [...r.text.matchAll(/^v \S+ (\S+) \S+$/gm)].map((m) => Number(m[1]))
  assert.ok(Math.max(...ys) < 0.34 && Math.max(...ys) > 0.32, 'posição local da malha aplicada, escala da raiz não')
  const vt = r.text.split('\n').find((l) => l.startsWith('vt '))!.split(' ').map(Number)
  const uv = (geo.getAttribute('uv') as THREE.BufferAttribute).getY(0)
  assert.ok(Math.abs(vt[2]! - (1 - uv)) < 1e-6, 'glTF: V invertido para o conversor desfazer')
  const skip = sceneToObj(root, ['corpo_2'], false)
  assert.deepEqual(objMeshes(skip.text).map((m) => m.name), ['corpo', 'corpo'])
  const map = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); map.userData.textures = ['ecco_val_jett']
  const g = new THREE.Group(); g.add(map)
  assert.equal(sceneToObj(g, [], true).materials[0]!.texture, 'ecco_val_jett', 'ydd/ydr: nome da textura do jogo vem do extras')
})
