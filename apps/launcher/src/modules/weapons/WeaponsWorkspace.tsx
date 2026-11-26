import { GunAnimatorWorkspace } from '../gun-animator/GunAnimatorWorkspace'

/** Weapon Studio compartilha projeto e viewport com o Gun Animator nesta primeira etapa. */
export function WeaponsWorkspace({ active }: { active: boolean }) {
  return <GunAnimatorWorkspace active={active} />
}
