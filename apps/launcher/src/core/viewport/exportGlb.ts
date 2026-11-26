import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import type { Object3D } from 'three'

export async function exportGlb(root: Object3D): Promise<ArrayBuffer> {
  const result = await new GLTFExporter().parseAsync(root, { binary: true, embedImages: true })
  if (!(result instanceof ArrayBuffer)) throw new Error('A exportação não gerou um arquivo GLB.')
  return result
}
