import { useState, useSyncExternalStore } from 'react'
import { animationsMeta, archetypesMeta, clientLua, fxmanifest, readme, weaponCode, weaponsMeta } from '../animator/export/resource'
import { projectStore } from '../animator/store'
import { Badge, Card, Title } from '../ui'
import { api } from '../api'
import { tr } from '../i18n'

/** Meta & Inventory: os arquivos gerados a partir da arma aberta no Gun Animator, para conferir e copiar. */
export function MetaInventory({ onAnimator }: { onAnimator: () => void }) {
  const project = useSyncExternalStore(projectStore.subscribe, projectStore.get)
  const files: Array<[string, string]> = [
    ['weapons.meta', weaponsMeta(project)],
    ['weaponarchetypes.meta', archetypesMeta(project)],
    ['weaponanimations.meta', animationsMeta(project)],
    ['fxmanifest.lua', fxmanifest(project, project.effects.some((e) => e.kind === 'pictures'))],
    ['client/vellum_fx.lua', clientLua(project)],
    ['Inventário (ox / qb)', readme(project, []).split('OX_INVENTORY')[1] ? 'OX_INVENTORY' + readme(project, []).split('OX_INVENTORY')[1]!.split('EFEITOS')[0] : ''],
  ]
  const [active, setActive] = useState(0)
  const [copied, setCopied] = useState(false)
  const file = files[active] ?? files[0]!
  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Title>{tr('Meta & Inventory')}</Title>
          <p className="text-sm text-sand/55">{tr('Arquivos gerados da arma aberta no Gun Animator:')}{' '}<span className="font-mono text-sand">{weaponCode(project.weapon.code)}</span> · {project.weapon.displayName}</p>
        </div>
        <button type="button" onClick={onAnimator} className="text-sm text-sand underline decoration-sand/40 underline-offset-4">{tr('Editar no Gun Animator')}</button>
      </div>
      <Card className="grid gap-0 p-0 md:grid-cols-[220px_1fr]">
        <nav className="flex flex-col border-b border-sand/10 p-2 md:border-b-0 md:border-r">
          {files.map(([n], i) => (
            <button key={n} type="button" onClick={() => { setActive(i); setCopied(false) }}
              className={`h-[30px] truncate px-3 text-left font-mono text-xs ${i === active ? 'bg-wine/[0.18] text-sand shadow-[inset_2px_0_0_#FFFFFF]' : 'text-sand/55 hover:text-sand'}`}>
              {n}
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center justify-between border-b border-sand/10 px-4 py-2">
            <Badge tone="muted">{file[0]}</Badge>
            <span className="flex shrink-0 gap-1.5">
              <button type="button" onClick={() => { void navigator.clipboard.writeText(file[1]); setCopied(true) }}
                className="inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap vl-cut-sm border border-sand/20 bg-ink-900 px-2.5 text-xs font-medium text-sand/75 transition-colors hover:border-sand/[0.38] hover:text-sand">{copied ? tr('Copiado') : tr('Copiar')}</button>
              <button type="button" onClick={() => void api.openWorkspace()}
                className="inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap vl-cut-sm border border-sand/20 bg-ink-900 px-2.5 text-xs font-medium text-sand/75 transition-colors hover:border-sand/[0.38] hover:text-sand">{tr('Mostrar na pasta')}</button>
            </span>
          </div>
          <pre className="max-h-[60vh] overflow-auto p-4 font-mono text-[11.5px] leading-relaxed text-sand/75 select-text">{file[1]}</pre>
        </div>
      </Card>
      <p className="text-xs text-sand/55">{tr('Para gerar o resource completo (com o .ydr/.ytd e as imagens), use Exportar arma no Gun Animator.')}</p>
    </div>
  )
}
