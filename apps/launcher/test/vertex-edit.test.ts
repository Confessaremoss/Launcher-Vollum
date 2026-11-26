import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyVertexCommand, VertexHistory, type VertexChange } from '../src/core/scene/vertexHistory.ts'
import { indicesInRect, nearestTriangleVertex } from '../src/core/scene/vertexSelection.ts'

test('vertex history applies and reverses geometry edits', () => {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0])
  const byMesh = new Map([['mesh', positions]])
  const changes: VertexChange[] = [{
    mesh: 'mesh',
    index: 1,
    before: [1, 0, 0],
    after: [2, 1, 0],
  }]
  const history = new VertexHistory()

  applyVertexCommand(byMesh, changes, 'after')
  history.record(changes)
  assert.deepEqual([...positions], [0, 0, 0, 2, 1, 0])
  assert.equal(history.canUndo, true)

  const undo = history.undo()
  assert.ok(undo)
  applyVertexCommand(byMesh, undo.changes, 'before')
  assert.deepEqual([...positions], [0, 0, 0, 1, 0, 0])

  const redo = history.redo()
  assert.ok(redo)
  applyVertexCommand(byMesh, redo.changes, 'after')
  assert.deepEqual([...positions], [0, 0, 0, 2, 1, 0])
})

test('recording after undo clears the redo branch', () => {
  const history = new VertexHistory()
  const change: VertexChange = { mesh: 'mesh', index: 0, before: [0, 0, 0], after: [1, 0, 0] }
  history.record([change])
  history.undo()
  history.record([{ ...change, after: [2, 0, 0] }])
  assert.equal(history.canRedo, false)
})

test('vertex command validates every target before changing any position', () => {
  const positions = new Float32Array([0, 0, 0])
  const byMesh = new Map([['mesh', positions]])
  const changes: VertexChange[] = [
    { mesh: 'mesh', index: 0, before: [0, 0, 0], after: [1, 0, 0] },
    { mesh: 'missing', index: 0, before: [0, 0, 0], after: [1, 0, 0] },
  ]
  assert.throws(() => applyVertexCommand(byMesh, changes, 'after'), /Vértice indisponível/)
  assert.deepEqual([...positions], [0, 0, 0])
})

test('nearest vertex selection supports indexed and non-indexed triangles', () => {
  const positions = new Float32Array([0, 0, 0, 2, 0, 0, 0, 2, 0])
  assert.equal(nearestTriangleVertex(positions, null, 0, [1.8, 0.1, 0]), 1)
  const indexed = new Float32Array([0, 0, 0, 0, 2, 0, 2, 0, 0])
  assert.equal(nearestTriangleVertex(indexed, new Uint16Array([2, 0, 1]), 0, [2, 0, 0]), 2)
})

test('box selection includes projected points on the rectangle boundary', () => {
  assert.deepEqual(
    indicesInRect([[0, 0], [-0.5, 0.5], [0.8, 0.8], null], { left: -0.5, right: 0, top: 0, bottom: 0.5 }),
    [0, 1],
  )
})
