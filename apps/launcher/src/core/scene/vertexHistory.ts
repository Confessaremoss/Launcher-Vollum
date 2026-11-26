export type VertexPosition = [number, number, number]

export type VertexChange = {
  mesh: string
  index: number
  before: VertexPosition
  after: VertexPosition
}

export type VertexCommand = { changes: VertexChange[] }

export class VertexHistory {
  private undoStack: VertexCommand[] = []
  private redoStack: VertexCommand[] = []

  get canUndo() {
    return this.undoStack.length > 0
  }

  get canRedo() {
    return this.redoStack.length > 0
  }

  record(changes: VertexChange[]) {
    if (!changes.length) return
    this.undoStack.push({
      changes: changes.map((change) => ({
        ...change,
        before: [...change.before],
        after: [...change.after],
      })),
    })
    this.redoStack = []
  }

  undo(): VertexCommand | null {
    const command = this.undoStack.pop()
    if (!command) return null
    this.redoStack.push(command)
    return command
  }

  redo(): VertexCommand | null {
    const command = this.redoStack.pop()
    if (!command) return null
    this.undoStack.push(command)
    return command
  }

  clear() {
    this.undoStack = []
    this.redoStack = []
  }
}

export function applyVertexCommand(
  positionsByMesh: ReadonlyMap<string, Float32Array>,
  changes: readonly VertexChange[],
  direction: 'before' | 'after',
) {
  for (const change of changes) {
    const positions = positionsByMesh.get(change.mesh)
    const offset = change.index * 3
    if (!positions || !Number.isInteger(change.index) || change.index < 0 || offset + 2 >= positions.length) {
      throw new RangeError(`Vértice indisponível: ${change.mesh}[${change.index}]`)
    }
  }

  for (const change of changes) {
    const positions = positionsByMesh.get(change.mesh)!
    positions.set(change[direction], change.index * 3)
  }
}
