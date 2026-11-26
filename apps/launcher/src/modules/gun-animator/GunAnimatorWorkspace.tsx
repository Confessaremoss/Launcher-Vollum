import { GunAnimator } from '../../animator/GunAnimator'
import { WorkspaceFrame } from '../../app/workspace/WorkspaceFrame'

/** Workspace do animador existente; mantém o editor montado ao alternar entre os módulos de armas. */
export function GunAnimatorWorkspace({ active }: { active: boolean }) {
  return (
    <WorkspaceFrame>
      <GunAnimator active={active} />
    </WorkspaceFrame>
  )
}
