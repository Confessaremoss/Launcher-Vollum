// Outliner: hierarquia da cena (arma, ossos, peças e anexos). Selecionar, renomear,
// ocultar e vincular o anexo a um osso da arma.
import { useState } from 'react'
import { GTA_BONES, type Attachment } from './types'
import { tr } from '../i18n'

export function Outliner({ model, bones, parts, animated, attachments, selectedPart, selectedAttach, hidden, onSelectPart, onSelectAttach, onRename, onBone, onToggleHidden }: {
  model: string | null
  bones: string[]
  parts: string[]
  /** Peças com movimento: ganham o marcador bordô. */
  animated?: ReadonlySet<string>
  attachments: Attachment[]
  selectedPart: string | null
  selectedAttach: string | null
  hidden: ReadonlySet<string>
  onSelectPart: (mesh: string) => void
  onSelectAttach: (id: string | null) => void
  onRename: (id: string, name: string) => void
  onBone: (id: string, bone: string) => void
  onToggleHidden: (id: string) => void
}) {
  const [open, setOpen] = useState({ bones: false, parts: true, attach: true })
  const [renaming, setRenaming] = useState<string | null>(null)
  const row = 'flex h-[30px] items-center gap-1.5 pr-1.5 text-xs'
  const head = (key: keyof typeof open, label: string, count: number) => (
    <button type="button" onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))} aria-expanded={open[key]}
      className="flex h-7 w-full items-center gap-1.5 pl-3 text-left text-xs text-sand/75 hover:text-sand">
      <svg viewBox="0 0 10 10" aria-hidden="true" className={`size-2 transition-transform ${open[key] ? 'rotate-90' : ''}`}><path d="M3 1.5 7 5 3 8.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
      {label}<span className="ml-auto pr-3 font-mono text-[10px] tabular-nums text-sand/35">{count}</span>
    </button>
  )

  return (
    <div role="tree" aria-label={tr('Outliner')} className="flex flex-col border-b border-sand/10">
      <p className="flex h-7 items-center border-b border-sand/10 px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{tr('Outliner')}</p>
      <p className="flex h-[30px] items-center gap-1.5 px-3 font-mono text-xs text-sand">
        <span aria-hidden="true" className="size-1.5 shrink-0 bg-wine" /><span className="truncate" title={model ?? undefined}>{model ?? 'nenhuma arma aberta'}</span>
      </p>
      {bones.length ? head('bones', 'Ossos', bones.length) : null}
      {open.bones && bones.map((b) => <p key={b} className={`${row} pl-7 text-sand/55`}>{b}</p>)}
      {head('parts', 'Peças', parts.length)}
      {open.parts && parts.map((m) => (
        <button key={m} type="button" onClick={() => onSelectPart(m)}
          className={`${row} w-full pl-7 text-left ${selectedPart === m && !selectedAttach ? 'bg-wine/[0.18] text-sand shadow-[inset_2px_0_0_#FFFFFF]' : 'text-sand/75 hover:bg-sand/5 hover:text-sand'}`}>
          <span className="min-w-0 flex-1 truncate" title={m}>{m}</span>
          {animated?.has(m) ? <span aria-label="animada" className="mr-1.5 size-1.5 shrink-0 bg-wine" /> : null}
        </button>
      ))}
      {head('attach', 'Anexos', attachments.length)}
      {open.attach && attachments.map((a) => (
        <div key={a.id} className={`${row} group pl-7 ${selectedAttach === a.id ? 'bg-wine/[0.18] text-sand shadow-[inset_2px_0_0_#FFFFFF]' : 'text-sand/75 hover:bg-sand/5'}`}>
          {renaming === a.id ? (
            <input autoFocus defaultValue={a.name} aria-label={tr('Novo nome')}
              onBlur={(e) => { onRename(a.id, e.target.value.trim() || a.name); setRenaming(null) }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(null) }}
              className="h-5 min-w-0 flex-1 border border-wine bg-black px-1 text-[11px] text-sand outline-none" />
          ) : (
            <button type="button" onClick={() => onSelectAttach(selectedAttach === a.id ? null : a.id)} onDoubleClick={() => setRenaming(a.id)} title={tr('Clique seleciona · duplo clique renomeia')}
              className={`min-w-0 flex-1 truncate text-left ${hidden.has(a.id) ? 'line-through opacity-50' : ''}`}>
              {a.name}
            </button>
          )}
          <select value={a.bone} onChange={(e) => onBone(a.id, e.target.value)} aria-label={`Osso de ${a.name}`} title={tr('Vincular ao osso')}
            className="h-5 w-20 vl-cut-sm border border-sand/20 bg-ink-800 text-[10px] text-sand/75">
            {GTA_BONES.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <button type="button" onClick={() => onToggleHidden(a.id)} aria-pressed={!hidden.has(a.id)} title={hidden.has(a.id) ? tr('Mostrar') : tr('Ocultar')}
            className="w-12 text-right text-[10px] text-sand/35 hover:text-sand">
            {hidden.has(a.id) ? 'mostrar' : 'ocultar'}
          </button>
        </div>
      ))}
      {open.attach && attachments.length === 0 ? <p className="pl-7 text-[11px] text-sand/35">{tr('Adicione na aba Anexos.')}</p> : null}
    </div>
  )
}
