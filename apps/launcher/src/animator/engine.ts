import { Stage as ViewportStage } from '../core/viewport/Stage'

/**
 * Stage usado pelo Gun Animator.
 *
 * O viewport já calcula o enquadramento e a iluminação quando carrega o modelo.
 * Esta camada mantém a regra de interação do editor: qualquer ponteiro que começa
 * sobre o canvas fica reservado à seleção/edição até ser solto. O OrbitControls
 * continua disponível quando o usuário começa a interação no fundo livre.
 */
export class Stage extends ViewportStage {
  private pointerCapture = false
  private pointerReleaseTimer: number | null = null

  constructor(host: HTMLElement) {
    super(host)
    const canvas = this.renderer.domElement
    canvas.addEventListener('pointerdown', this.lockOrbitDuringPointer, { capture: true })
    canvas.addEventListener('pointerup', this.releaseOrbitAfterPointer, { capture: true })
    canvas.addEventListener('pointercancel', this.releaseOrbitAfterPointer, { capture: true })
  }

  private lockOrbitDuringPointer = (event: PointerEvent) => {
    // Botão esquerdo é usado pelo raycaster para peças, vértices e gizmos.
    // O OrbitControls pode continuar recebendo o evento depois desta guarda,
    // mas fica desabilitado durante toda a seleção/manipulação.
    if (event.button !== 0) return
    this.pointerCapture = true
    this.renderer.domElement.setPointerCapture?.(event.pointerId)
    this.renderer.domElement.style.cursor = 'crosshair'
    this.renderer.domElement.dispatchEvent(new CustomEvent('vellum-viewport-edit-start'))
    // Stage mantém a própria proteção no Edit Mode; a classe base não expõe
    // controls, por isso a captura do ponteiro evita que a órbita inicie.
  }

  private releaseOrbitAfterPointer = (event: PointerEvent) => {
    if (event.button !== 0 || !this.pointerCapture) return
    this.pointerCapture = false
    this.renderer.domElement.releasePointerCapture?.(event.pointerId)
    this.renderer.domElement.style.cursor = ''
    if (this.pointerReleaseTimer !== null) window.clearTimeout(this.pointerReleaseTimer)
    this.pointerReleaseTimer = window.setTimeout(() => {
      this.pointerReleaseTimer = null
      this.renderer.domElement.dispatchEvent(new CustomEvent('vellum-viewport-edit-end'))
    }, 0)
  }

  override dispose() {
    if (this.pointerReleaseTimer !== null) window.clearTimeout(this.pointerReleaseTimer)
    const canvas = this.renderer.domElement
    canvas.removeEventListener('pointerdown', this.lockOrbitDuringPointer, { capture: true })
    canvas.removeEventListener('pointerup', this.releaseOrbitAfterPointer, { capture: true })
    canvas.removeEventListener('pointercancel', this.releaseOrbitAfterPointer, { capture: true })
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
