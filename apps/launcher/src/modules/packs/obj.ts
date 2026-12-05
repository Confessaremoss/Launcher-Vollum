// Leitura leve do .obj/.mtl para a interface: lista de malhas (o/g + usemtl) e textura difusa de cada material.
// A conversão de verdade (.obj → .ydr) é feita no sidecar com as mesmas regras de agrupamento.

export type ObjMesh = { name: string; material: string; triangles: number }
export type MtlMaterial = { map: string | null; kd: [number, number, number] }

export function objMeshes(text: string): ObjMesh[] {
  const out: ObjMesh[] = []
  let obj = 'malha'
  let mat = 'default'
  const at = new Map<string, ObjMesh>()
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line[0] === '#') continue
    const sp = line.indexOf(' ')
    const tag = sp < 0 ? line : line.slice(0, sp)
    const rest = sp < 0 ? '' : line.slice(sp + 1).trim()
    if (tag === 'o' || tag === 'g') obj = rest || 'malha'
    else if (tag === 'usemtl') mat = rest.split(/\s+/)[0] || 'default'
    else if (tag === 'f') {
      const n = rest.split(/\s+/).length
      if (n < 3) continue
      const key = `${obj}\u0000${mat}`
      let m = at.get(key)
      if (!m) { m = { name: obj, material: mat, triangles: 0 }; at.set(key, m); out.push(m) }
      m.triangles += n - 2
    }
  }
  return out
}

/** Bibliotecas de material citadas pelo .obj (mtllib). */
export const objMtlLibs = (text: string) => [...text.matchAll(/^\s*mtllib\s+(.+?)\s*$/gm)].map((m) => m[1]!.split(/[\\/]/).pop()!.toLowerCase())

export function parseMtl(text: string): Map<string, MtlMaterial> {
  const out = new Map<string, MtlMaterial>()
  let cur: MtlMaterial | null = null
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    const m = /^(\S+)\s+(.*)$/.exec(line)
    if (!m) continue
    const [, tag, rest] = m as unknown as [string, string, string]
    if (tag === 'newmtl') { cur = { map: null, kd: [1, 1, 1] }; out.set(rest.split(/\s+/)[0]!, cur) }
    else if (cur && tag === 'map_Kd') cur.map = rest.split(/\s+/).pop()!.split(/[\\/]/).pop()!.toLowerCase()
    else if (cur && tag === 'Kd') {
      const k = rest.split(/\s+/).map(Number)
      if (k.length >= 3 && k.every((x) => Number.isFinite(x))) cur.kd = [k[0]!, k[1]!, k[2]!]
    }
  }
  return out
}

/** Nome de textura válido no .ytd a partir do modelo e do material. */
export const textureName = (model: string, material: string, single: boolean) =>
  single ? model : `${model}_${material.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'mat'}`
