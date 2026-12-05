// Arquivo 3D (glb/gltf/fbx/obj/ydd/ydr) → cena do three, e imagem → PNG. Usado pelo estúdio de pelúcias e
// pelo export de arma (objeto 3D dos efeitos vira .ydr pelo mesmo conversor .obj → .ydr do sidecar).
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { api } from '../../api'
import { tr } from '../../i18n'

export type SceneKind = 'gltf' | 'fbx' | 'obj' | 'game'
/** UV do glTF (e do glb do CodeWalker) vem com V invertido em relação ao .obj. */
export const flipsUv = (k: SceneKind) => k === 'gltf' || k === 'game'

/** Imagem (bytes ou já carregada) → PNG de até 2048 px; sem imagem, um PNG liso da cor do material. */
export async function toPng(src: Uint8Array | CanvasImageSource | null, color: [number, number, number]): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d')!
  const img = src instanceof Uint8Array ? await createImageBitmap(new Blob([src.slice().buffer as ArrayBuffer])) : src
  const w = img ? Number((img as { width?: number }).width) || 0 : 0
  const h = img ? Number((img as { height?: number }).height) || 0 : 0
  if (img && w && h) {
    const s = Math.min(1, 2048 / Math.max(w, h))
    canvas.width = Math.max(1, Math.round(w * s)); canvas.height = Math.max(1, Math.round(h * s))
    g.drawImage(img, 0, 0, canvas.width, canvas.height)
  } else {
    canvas.width = canvas.height = 8
    g.fillStyle = `rgb(${color.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255)).join(',')})`
    g.fillRect(0, 0, 8, 8)
  }
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
  if (!blob) throw new Error(tr('Não foi possível ler essa textura.'))
  return new Uint8Array(await blob.arrayBuffer())
}

/** Arquivo 3D → cena do three. ydd/ydr passam pelo CodeWalker (glb com o nome das texturas no extras). */
export async function loadScene(name: string, data: Uint8Array): Promise<{ scene: THREE.Object3D; kind: SceneKind }> {
  const buf = data.slice().buffer as ArrayBuffer
  const ext = name.split('.').pop()!.toLowerCase()
  if (ext === 'glb' || ext === 'gltf') return { scene: (await new GLTFLoader().parseAsync(buf, '')).scene, kind: 'gltf' }
  if (ext === 'fbx') return { scene: new FBXLoader().parse(buf, ''), kind: 'fbx' }
  if (ext === 'obj') return { scene: new OBJLoader().parse(new TextDecoder().decode(data)), kind: 'obj' }
  const glb = await api.cw.model(data, ext === 'ydr' ? 'ydr' : 'ydd')
  return { scene: (await new GLTFLoader().parseAsync(glb.slice().buffer as ArrayBuffer, '')).scene, kind: 'game' }
}

