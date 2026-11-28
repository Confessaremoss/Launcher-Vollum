// Controles compactos do painel do Gun Animator (estilo do site: preto, bordô e bege).
import type { CSSProperties, ReactNode } from 'react'

export const SWATCHES = ['#ffffff', '#ECD3B5', '#800020', '#ff2d2d', '#ff8a00', '#ffd400', '#3cff6b', '#00e5ff', '#2f6bff', '#a64dff', '#ff4fd8']

export function Section({ title, hint, children, right }: { title: string; hint?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="flex flex-col border-b border-sand/10">
      <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-b border-sand/10 px-3">
        <p className="min-w-0 truncate font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55" title={title}>{title}</p>
        {right ? <span className="shrink-0">{right}</span> : null}
      </div>
      <div className="flex flex-col gap-2 px-3 py-3">
        {hint ? <p className="text-xs leading-relaxed text-sand/55">{hint}</p> : null}
        {children}
      </div>
    </section>
  )
}

export function Label({ children }: { children: ReactNode }) {
  return <span className="text-xs text-sand/55">{children}</span>
}

export function Slider({
  label, value, min, max, step = 0.01, unit = '', onChange, hint,
}: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; hint?: string }) {
  const pct = max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0
  return (
    <label className="flex flex-col" title={hint}>
      <span className="grid h-7 grid-cols-[minmax(72px,38%)_1fr_44px] items-center gap-2">
        <span className="truncate text-xs text-sand/55">{label}</span>
        <input
          type="range" min={min} max={max} step={step} value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="vl-range" style={{ '--p': `${pct}%` } as unknown as CSSProperties}
        />
        <span className="truncate text-right font-mono text-xs tabular-nums text-sand">{Number(value.toFixed(3))}{unit}</span>
      </span>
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
    <label className={`flex shrink-0 items-center gap-2 whitespace-nowrap text-xs text-sand/75 ${disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer hover:text-sand'}`}>
      <input type="checkbox" role="switch" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      {/* Toggle: trilho bordô quando ligado. */}
      <span aria-hidden="true" className={`relative h-3 w-6 shrink-0 rounded-[2px] border transition-colors duration-150 peer-focus-visible:outline peer-focus-visible:outline-1 peer-focus-visible:outline-sand ${value ? 'border-wine bg-wine' : 'border-sand/20 bg-ink-900'}`}>
        <span className={`absolute top-[1px] h-2 w-2 bg-sand transition-[left] duration-150 ${value ? 'left-[13px]' : 'left-[1px]'}`} />
      </span>
      {label}
    </label>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex h-7 shrink-0 overflow-hidden rounded-[2px] border border-sand/20">
      {options.map(([v, l]) => (
        <button
          key={v} type="button" onClick={() => onChange(v)} aria-pressed={value === v}
          className={`h-full min-w-7 whitespace-nowrap px-2.5 text-xs transition-colors duration-150 ${value === v ? 'bg-wine/[0.18] text-sand shadow-[inset_0_-1px_0_#800020]' : 'text-sand/55 hover:text-sand'}`}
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
