// Abre arquivos 3D do Vault (glb/gltf/obj/fbx/ydr/ydd) como objeto three.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { modelGlb } from '../clothing/texture'

export const MODEL_TYPES = ['glb', 'gltf', 'obj', 'fbx', 'ydr', 'ydd'] as const
export const isModel = (type: string) => (MODEL_TYPES as readonly string[]).includes(type)

const buf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer

export async function loadModelObject(type: string, data: Uint8Array): Promise<THREE.Object3D> {
  if (type === 'obj') return new OBJLoader().parse(new TextDecoder().decode(data))
  if (type === 'fbx') return new FBXLoader().parse(buf(data), '')
  if (type === 'ydr' || type === 'ydd') {
    const { glb, yUp } = await modelGlb(data, undefined, type)
    const o = (await new GLTFLoader().parseAsync(glb, '')).scene
    if (!yUp) o.rotation.x = -Math.PI / 2
    return o
  }
  return (await new GLTFLoader().parseAsync(buf(data), '')).scene
}
