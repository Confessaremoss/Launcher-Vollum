import { Stage as ViewportStage } from '../core/viewport/Stage'

/** Stage façade that keeps mesh editing isolated from camera orbit. */
export class Stage extends ViewportStage {
  private editingPointer = false
  private readonly orbit: { enabled: boolean }

  constructor(host: HTMLElement) {
    super(host)
    // Stage owns these objects; keep the façade typed narrowly so no project
    // or .vellum contract is changed just to control pointer interaction.
    this.orbit = (this as unknown as { controls: { enabled: boolean } }).controls
    const canvas = this.renderer.domElement
    canvas.addEventListener('pointerdown', this.onPointerDown, { capture: true })
    canvas.addEventListener('pointerup', this.onPointerUp, { capture: true })
    canvas.addEventListener('pointercancel', this.onPointerUp, { capture: true })
  }

  private onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return
    this.editingPointer = true
    // The base Stage raycaster handles the hit. Prevent OrbitControls from
    // interpreting the same left click as a camera rotation.
    this.orbit.enabled = false
    event.stopImmediatePropagation()
  }

  private onPointerUp = (event: PointerEvent) => {
    if (event.button !== 0 || !this.editingPointer) return
    this.editingPointer = false
    event.stopImmediatePropagation()
    // The base Stage's dragging-changed listener remains authoritative while a
    // TransformControls gizmo is active. A deferred release lets its pointerup
    // finish before the free-scene orbit becomes available again.
    queueMicrotask(() => {
      const gizmo = (this as unknown as { vertexGizmo: { dragging: boolean } }).vertexGizmo
      if (!gizmo.dragging) this.orbit.enabled = true
    })
  }

  override dispose() {
    const canvas = this.renderer.domElement
    canvas.removeEventListener('pointerdown', this.onPointerDown, { capture: true })
    canvas.removeEventListener('pointerup', this.onPointerUp, { capture: true })
    canvas.removeEventListener('pointercancel', this.onPointerUp, { capture: true })
    super.dispose()
  }
}

export type {
  ModelInfo,
  PickHandler,
  PreviewState,
  RenderMode,
  ViewOptions,
  VertexEditState,
} from '../core/viewport/Stage'
