// Cena do three (glb/fbx/ydd carregados) → texto .obj + materiais, para o mesmo conversor .obj → .ydr do sidecar.
// Malha skinned sai na pose de bind (o esqueleto não vai para o prop: o .ydr de pelúcia é estático).
import * as THREE from 'three'

/** ref = nome do arquivo da textura que o material pede (FBX/glTF com imagem externa); null = sem mapa. */
export type SceneMaterial = { name: string; texture: string | null; image: CanvasImageSource | null; ref: string | null; color: [number, number, number] }

/** Nomes únicos e estáveis para as malhas (a lista, o clique e o .obj usam o mesmo nome). */
export function nameMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const seen = new Map<string, number>()
  const out: THREE.Mesh[] = []
  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return
    const m = o as THREE.Mesh
    const base = (m.name || 'malha').replace(/\s+/g, '_').slice(0, 48)
    const k = (seen.get(base) ?? 0) + 1
    seen.set(base, k)
    m.name = k === 1 ? base : `${base}_${k}`
    out.push(m)
  })
  return out
}

/** Material: nome; textura do sidecar (ydd/ydr) no extras; ou imagem do mapa difuso (glb/fbx). */
function materialOf(mesh: THREE.Mesh, mat: THREE.Material, index: number): SceneMaterial {
  const fromGame = (mesh.userData?.textures as string[] | undefined)?.find(Boolean) ?? null
  const std = mat as THREE.MeshStandardMaterial
  const raw = (std.map?.image as CanvasImageSource | undefined) ?? null
  const name = (fromGame ?? (mat.name || `mat_${index}`)).replace(/\s+/g, '_')
  const c = std.color ?? new THREE.Color(1, 1, 1)
  return { name, texture: fromGame, image: imageReady(raw) ? raw : null, ref: std.map ? mapFile(std.map) : null, color: [c.r, c.g, c.b] }
}

/** Imagem já decodificada (FBX/glTF com arquivo externo deixa um <img> vazio: largura 0, vira cor lisa 8×8). */
export function imageReady(img: CanvasImageSource | null): boolean {
  if (!img) return false
  if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) return img.complete && img.naturalWidth > 0
  return Number((img as { width?: number }).width) > 0
}

/** Nome do arquivo de imagem que o mapa pede (src do <img>, nome da textura ou userData do FBX). */
function mapFile(t: THREE.Texture): string {
  const src = typeof HTMLImageElement !== 'undefined' && t.image instanceof HTMLImageElement ? t.image.getAttribute('src') ?? '' : ''
  const raw = [src, t.name, (t.userData as { fileName?: string } | undefined)?.fileName ?? ''].find((x) => x && !/^(blob|data):/.test(x)) ?? t.name ?? ''
  const last = raw.split(/[?#]/)[0]!.split(/[\\/]/).pop() ?? ''
  try { return decodeURIComponent(last).toLowerCase() } catch { return last.toLowerCase() }
}

/**
 * gltf: UV do glTF (origem no topo, como o GTA). O conversor inverte o V do .obj, então aqui sai 1 - v para
 * voltar igual. FBX já vem no padrão do .obj (V para cima).
 */
export function sceneToObj(root: THREE.Object3D, skip: readonly string[], gltf: boolean): { text: string; materials: SceneMaterial[] } {
  root.updateMatrixWorld(true)
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const lines: string[] = ['# VELLUM: exportado da cena para o conversor de pelúcia']
  const materials = new Map<string, SceneMaterial>()
  let vBase = 1
  const p = new THREE.Vector3()
  const nrm = new THREE.Vector3()
  for (const mesh of nameMeshes(root)) {
    if (skip.includes(mesh.name) || !mesh.visible) continue
    const g = mesh.geometry as THREE.BufferGeometry
    const pos = g.getAttribute('position')
    if (!pos) continue
    const nor = g.getAttribute('normal')
    const uv = g.getAttribute('uv')
    const m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld)
    const nm = new THREE.Matrix3().getNormalMatrix(m)
    for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).applyMatrix4(m); lines.push(`v ${p.x} ${p.y} ${p.z}`) }
    for (let i = 0; i < pos.count; i++) lines.push(uv ? `vt ${uv.getX(i)} ${gltf ? 1 - uv.getY(i) : uv.getY(i)}` : 'vt 0 0')
    for (let i = 0; i < pos.count; i++) { if (nor) nrm.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); else nrm.set(0, 1, 0); lines.push(`vn ${nrm.x} ${nrm.y} ${nrm.z}`) }
    lines.push(`o ${mesh.name}`)
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const groups = g.groups.length ? g.groups : [{ start: 0, count: g.index ? g.index.count : pos.count, materialIndex: 0 }]
    const idx = g.index
    for (const grp of groups) {
      const mat = mats[grp.materialIndex ?? 0] ?? mats[0]!
      const sm = materialOf(mesh, mat, materials.size)
      if (!materials.has(sm.name)) materials.set(sm.name, sm)
      lines.push(`usemtl ${sm.name}`)
      for (let k = grp.start; k + 2 < grp.start + grp.count; k += 3) {
        const a = (idx ? idx.getX(k) : k) + vBase, b = (idx ? idx.getX(k + 1) : k + 1) + vBase, c = (idx ? idx.getX(k + 2) : k + 2) + vBase
        lines.push(`f ${a}/${a}/${a} ${b}/${b}/${b} ${c}/${c}/${c}`)
      }
    }
    vBase += pos.count
  }
  return { text: lines.join('\n') + '\n', materials: [...materials.values()] }
}
