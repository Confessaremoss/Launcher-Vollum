import { tr } from '../../i18n'
export type WeaponsTool = 'weapons' | 'texture' | 'meta'

const TOOLS: Array<[WeaponsTool, string]> = [
  ['weapons', 'Arma e Export'],
  ['texture', 'Texturas'],
  ['meta', 'Meta & Inventory'],
]

/** Cabeçalho da área de armas: só o nome da ferramenta (a troca fica no menu lateral, sem abas duplicadas). */
export function WeaponsModule({ active }: { active: WeaponsTool; onSelect?: (tool: WeaponsTool) => void }) {
  const label = TOOLS.find(([t]) => t === active)?.[1] ?? 'Armas'
  return (
    <header className="flex h-11 shrink-0 items-center gap-2 border-b border-sand/10 px-4">
      <p className="text-sm font-semibold text-sand">{tr('Armas')}</p>
      <span aria-hidden="true" className="text-sand/35">/</span>
      <p className="text-sm text-sand/75">{label}</p>
    </header>
  )
}
