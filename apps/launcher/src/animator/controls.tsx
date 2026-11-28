// Controles compactos do painel do Gun Animator (estilo do site: preto, bordô e bege).
import type { ReactNode } from 'react'

export const SWATCHES = ['#ffffff', '#ECD3B5', '#800020', '#ff2d2d', '#ff8a00', '#ffd400', '#3cff6b', '#00e5ff', '#2f6bff', '#a64dff', '#ff4fd8']

export function Section({ title, hint, children, right }: { title: string; hint?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-sand/10 px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-sand">{title}</p>
        {right}
      </div>
      {hint ? <p className="-mt-1.5 text-xs leading-relaxed text-sand/55">{hint}</p> : null}
      {children}
    </section>
  )
}

export function Label({ children }: { children: ReactNode }) {
  return <span className="text-xs text-sand/55">{children}</span>
}

export function Slider({
  label, value, min, max, step = 0.01, unit = '', onChange, hint,
}: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <Label>{label}</Label>
        <span className="text-xs tabular-nums text-sand">{Number(value.toFixed(3))}{unit}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 w-full cursor-pointer appearance-none rounded-full bg-sand/15 accent-wine"
      />
      {hint ? <span className="text-[10px] text-sand/35">{hint}</span> : null}
    </label>
  )
}

export function Num({ label, value, onChange, step = 1, min, max, hint }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <input
        type="number" value={value} step={step} min={min} max={max}
        onChange={(e) => {
          const v = Number(e.target.value)
          if (Number.isFinite(v)) onChange(v)
        }}
        className="h-7 rounded-[2px] border border-sand/20 bg-ink-800 px-2 font-mono text-xs text-sand outline-none focus:border-sand"
      />
      {hint ? <span className="text-[10px] text-sand/35">{hint}</span> : null}
    </label>
  )
}

export function Text({ label, value, onChange, mono }: { label: string; value: string; onChange: (v: string) => void; mono?: boolean }) {
  return (
    <label className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <input
        value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false}
        className={`h-7 rounded-[2px] border border-sand/20 bg-ink-800 px-2 text-xs text-sand outline-none focus:border-sand ${mono ? 'font-mono' : ''}`}
      />
    </label>
  )
}

export function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <label className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <select
        value={value} onChange={(e) => onChange(e.target.value as T)}
        className="h-7 rounded-[2px] border border-sand/20 bg-ink-800 px-2 text-xs text-sand outline-none focus:border-sand"
      >
        {options.map(([v, l]) => <option key={v} value={v} className="bg-black">{l}</option>)}
      </select>
    </label>
  )
}

export function Toggle({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-center gap-2 text-xs text-sand/75 ${disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}>
      <input type="checkbox" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="size-3.5 accent-wine" />
      {label}
    </label>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1">
      {options.map(([v, l]) => (
        <button
          key={v} type="button" onClick={() => onChange(v)}
          className={`h-6 min-w-7 rounded-[2px] px-2 text-[11px] transition ${value === v ? 'bg-wine text-sand' : 'border border-sand/10 text-sand/75 hover:border-sand/[0.38]'}`}
        >
          {l}
        </button>
      ))}
    </div>
  )
}

export function Colors({ value, onChange, multi }: { value: string[]; onChange: (v: string[]) => void; multi?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-1.5">
        {value.map((c, i) => (
          <input
            key={i} type="color" value={c}
            onChange={(e) => onChange(value.map((x, j) => (j === i ? e.target.value : x)))}
            className="h-7 w-9 cursor-pointer rounded-[2px] border border-sand/20 bg-ink-800"
            aria-label={`Cor ${i + 1}`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        {SWATCHES.map((c) => (
          <button
            key={c} type="button" aria-label={c}
            onClick={() => onChange(multi ? [...value.slice(-1), c] : [c])}
            className="size-5 rounded-[2px] border border-sand/20 transition hover:scale-110"
            style={{ background: c }}
          />
        ))}
      </div>
    </div>
  )
}

export function SmallButton({ children, onClick, tone = 'ghost', disabled, title, icon }: { children: ReactNode; onClick?: () => void; tone?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; title?: string; icon?: ReactNode }) {
  const look =
    tone === 'primary' ? 'border border-wine bg-wine text-sand hover:bg-wine-hover'
      : tone === 'danger' ? 'border border-wine bg-ink-900 text-sand hover:bg-wine/[0.18]'
        : 'border border-sand/20 bg-ink-900 text-sand/75 hover:border-sand/[0.38] hover:text-sand'
  // Com ícone: até 1440px o botão vira só o ícone (28x28) e o texto vai para o title.
  const label = typeof children === 'string' ? children : undefined
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title ?? (icon ? label : undefined)} aria-label={icon ? label : undefined}
      className={`inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[2px] px-2.5 text-xs font-medium transition-colors disabled:opacity-40 ${icon ? 'max-[1440px]:w-7 max-[1440px]:px-0' : ''} ${look}`}>
      {icon}
      {icon ? <span className="max-[1440px]:hidden">{children}</span> : children}
    </button>
  )
}

/** Ícone fino (stroke 1.5) para botões que recolhem. */
export function Icon({ d }: { d: string }) {
  return <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="square"><path d={d} /></svg>
}
export const ICONS = {
  open: 'M2 4h4l1.5 1.5H14V13H2z',
  project: 'M3 2h7l3 3v9H3z M10 2v3h3',
  save: 'M3 3h8l2 2v8H3z M5 3v3h5V3 M5 13V9h6v4',
  export: 'M8 2v8 M5 7l3 3 3-3 M3 12v2h10v-2',
}
