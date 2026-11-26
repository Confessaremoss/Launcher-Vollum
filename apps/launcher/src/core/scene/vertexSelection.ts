import type { VertexPosition } from './vertexHistory'

export type Rect2D = { left: number; right: number; top: number; bottom: number }

export function nearestTriangleVertex(
  positions: ArrayLike<number>,
  indices: ArrayLike<number> | null,
  faceIndex: number,
  hit: VertexPosition,
): number | null {
  if (!Number.isInteger(faceIndex) || faceIndex < 0) return null
  const first = faceIndex * 3
  let nearest: number | null = null
  let distance = Number.POSITIVE_INFINITY

  for (let corner = 0; corner < 3; corner++) {
    const positionIndex = first + corner
    if (indices && positionIndex >= indices.length) return null
    const vertexIndex = indices ? Number(indices[positionIndex]) : positionIndex
    const offset = vertexIndex * 3
    if (!Number.isInteger(vertexIndex) || vertexIndex < 0 || offset + 2 >= positions.length) return null
    const dx = Number(positions[offset]) - hit[0]
    const dy = Number(positions[offset + 1]) - hit[1]
    const dz = Number(positions[offset + 2]) - hit[2]
    const nextDistance = dx * dx + dy * dy + dz * dz
    if (nextDistance < distance) {
      distance = nextDistance
      nearest = vertexIndex
    }
  }

  return nearest
}

export function indicesInRect(projected: readonly (readonly [number, number] | null)[], rect: Rect2D): number[] {
  const selected: number[] = []
  for (let index = 0; index < projected.length; index++) {
    const point = projected[index]
    if (!point) continue
    if (point[0] >= rect.left && point[0] <= rect.right && point[1] >= rect.top && point[1] <= rect.bottom) selected.push(index)
  }
  return selected
}
