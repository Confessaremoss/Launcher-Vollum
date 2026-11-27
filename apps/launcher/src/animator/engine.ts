import * as THREE from 'three'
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
    const internals = this as unknown as {
      camera: THREE.Camera
      meshes: Map<string, THREE.Mesh>
      vertexEditMode: boolean
      vertexGizmo: { dragging: boolean; axis: string | null }
    }
    const bounds = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    )
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, internals.camera)
    const meshHit = ray.intersectObjects([...internals.meshes.values()].filter((mesh) => mesh.visible), false).length > 0
    const gizmoHit = Boolean(internals.vertexGizmo.axis || internals.vertexGizmo.dragging)
    if (!meshHit && !gizmoHit) return
    this.editingPointer = true
    this.orbit.enabled = false
  }

  private onPointerUp = (event: PointerEvent) => {
    if (event.button !== 0 || !this.editingPointer) return
    this.editingPointer = false
    // Let the base raycaster and TransformControls finish first. Their
    // dragging-changed listener keeps OrbitControls disabled while dragging.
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
