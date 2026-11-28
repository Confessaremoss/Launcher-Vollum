export type WeaponsTool = 'weapons' | 'texture' | 'meta'

const TOOLS: Array<[WeaponsTool, string]> = [
  ['weapons', 'Arma e Export'],
  ['texture', 'Texturas'],
  ['meta', 'Meta & Inventory'],
]

export function WeaponsModule({ active, onSelect }: {
  active: WeaponsTool
  onSelect: (tool: WeaponsTool) => void
}) {
  return (
    <header className="flex h-11 shrink-0 items-center justify-between gap-4 border-b border-sand/10 px-4">
      <p className="text-sm font-semibold text-sand">Armas</p>
      <nav aria-label="Ferramentas de armas" className="flex items-center gap-1">
        {TOOLS.map(([tool, label]) => (
          <button
            key={tool}
            type="button"
            aria-pressed={active === tool}
            onClick={() => onSelect(tool)}
            className={`rounded-[2px] px-3 py-1.5 text-xs transition-colors ${active === tool ? 'bg-wine/[0.18] text-sand' : 'text-sand/55 hover:bg-sand/5 hover:text-sand'}`}
          >
            {label}
          </button>
        ))}
      </nav>
    </header>
  )
}
