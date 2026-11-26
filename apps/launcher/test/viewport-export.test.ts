import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, MeshBasicMaterial, Scene, BufferGeometry, Float32BufferAttribute } from 'three'
import { exportGlb } from '../src/core/viewport/exportGlb.ts'

if (typeof FileReader === 'undefined') {
  Object.defineProperty(globalThis, 'FileReader', {
    configurable: true,
    value: class {
      result: ArrayBuffer | null = null
      onloadend: (() => void) | null = null

      readAsArrayBuffer(blob: Blob) {
        void blob.arrayBuffer().then((result) => {
          this.result = result
          this.onloadend?.()
        })
      }
    },
  })
}

test('GLB exporter returns a valid binary glTF container', async () => {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([
    0, 0, 0,
    1, 0, 0,
    0, 1, 0,
  ], 3))
  const scene = new Scene()
  scene.add(new Mesh(geometry, new MeshBasicMaterial({ color: 0xffffff })))

  const glb = await exportGlb(scene)
  const view = new DataView(glb)
  assert.equal(view.getUint32(0, true), 0x46546c67)
  assert.equal(view.getUint32(4, true), 2)
  assert.equal(view.getUint32(8, true), glb.byteLength)
})
