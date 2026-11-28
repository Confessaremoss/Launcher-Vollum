// Outliner: hierarquia da cena (arma, ossos, peças e anexos). Selecionar, renomear,
// ocultar e vincular o anexo a um osso da arma.
import { useState } from 'react'
import { GTA_BONES, type Attachment } from './types'

export function Outliner({ model, bones, parts, attachments, selectedPart, selectedAttach, hidden, onSelectPart, onSelectAttach, onRename, onBone, onToggleHidden }: {
  model: string | null
  bones: string[]
  parts: string[]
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
  const row = 'flex h-6 items-center gap-1.5 pr-1.5 font-mono text-[11px]'
  const head = (key: keyof typeof open, label: string, count: number) => (
    <button type="button" onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))} aria-expanded={open[key]}
      className="flex h-6 w-full items-center gap-1 pl-3 text-left text-[10px] uppercase tracking-[0.14em] text-sand/55 hover:text-sand">
      <svg viewBox="0 0 10 10" aria-hidden="true" className={`size-2 transition-transform ${open[key] ? 'rotate-90' : ''}`}><path d="M3 1.5 7 5 3 8.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
      {label}<span className="ml-auto pr-2 font-mono text-sand/35">{count}</span>
    </button>
  )

  return (
    <div role="tree" aria-label="Outliner" className="flex flex-col border-b border-sand/10 py-1.5">
      <p className="flex h-6 items-center gap-1.5 px-3 font-mono text-[11px] text-sand">
        <span aria-hidden="true" className="size-1.5 bg-wine" />{model ?? 'nenhuma arma aberta'}
      </p>
      {bones.length ? head('bones', 'Ossos', bones.length) : null}
      {open.bones && bones.map((b) => <p key={b} className={`${row} pl-7 text-sand/55`}>{b}</p>)}
      {head('parts', 'Peças', parts.length)}
      {open.parts && parts.map((m) => (
        <button key={m} type="button" onClick={() => onSelectPart(m)}
          className={`${row} w-full truncate pl-7 text-left ${selectedPart === m && !selectedAttach ? 'bg-wine/[0.18] text-sand' : 'text-sand/55 hover:bg-sand/5 hover:text-sand'}`}>
          {m}
        </button>
      ))}
      {head('attach', 'Anexos', attachments.length)}
      {open.attach && attachments.map((a) => (
        <div key={a.id} className={`${row} group pl-7 ${selectedAttach === a.id ? 'bg-wine/[0.18] text-sand' : 'text-sand/55 hover:bg-sand/5'}`}>
          {renaming === a.id ? (
            <input autoFocus defaultValue={a.name} aria-label="Novo nome"
              onBlur={(e) => { onRename(a.id, e.target.value.trim() || a.name); setRenaming(null) }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(null) }}
              className="h-5 min-w-0 flex-1 border border-wine bg-black px-1 text-[11px] text-sand outline-none" />
          ) : (
            <button type="button" onClick={() => onSelectAttach(selectedAttach === a.id ? null : a.id)} onDoubleClick={() => setRenaming(a.id)} title="Clique seleciona · duplo clique renomeia"
              className={`min-w-0 flex-1 truncate text-left ${hidden.has(a.id) ? 'line-through opacity-50' : ''}`}>
              {a.name}
            </button>
          )}
          <select value={a.bone} onChange={(e) => onBone(a.id, e.target.value)} aria-label={`Osso de ${a.name}`} title="Vincular ao osso"
            className="h-5 w-20 rounded-[2px] border border-sand/20 bg-ink-800 text-[10px] text-sand/75">
            {GTA_BONES.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <button type="button" onClick={() => onToggleHidden(a.id)} aria-pressed={!hidden.has(a.id)} title={hidden.has(a.id) ? 'Mostrar' : 'Ocultar'}
            className="w-12 text-right text-[10px] text-sand/35 hover:text-sand">
            {hidden.has(a.id) ? 'mostrar' : 'ocultar'}
          </button>
        </div>
      ))}
      {open.attach && attachments.length === 0 ? <p className="pl-7 text-[11px] text-sand/35">Adicione na aba Anexos.</p> : null}
    </div>
  )
}
