import { GunAnimator } from '../../animator/GunAnimator'

export type AnimatorFocus = 'animate' | 'weapon'

export function GunAnimatorModule({ active, focus }: { active: boolean; focus: AnimatorFocus }) {
  return <GunAnimator active={active} focus={focus} />
}
