// Controles compactos do painel do Gun Animator (estilo do site: preto, bordô e bege).
import type { ReactNode } from 'react'

export const SWATCHES = ['#ffffff', '#ECD3B5', '#800020', '#ff2d2d', '#ff8a00', '#ffd400', '#3cff6b', '#00e5ff', '#2f6bff', '#a64dff', '#ff4fd8']

export function Section({ title, hint, children, right }: { title: string; hint?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-sand/10 px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-sand/70">{title}</p>
        {right}
      </div>
      {hint ? <p className="-mt-1 text-[11px] leading-relaxed text-ink/45">{hint}</p> : null}
      {children}
    </section>
  )
}

export function Label({ children }: { children: ReactNode }) {
  return <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/50">{children}</span>
}

export function Slider({
  label, value, min, max, step = 0.01, unit = '', onChange, hint,
}: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <Label>{label}</Label>
        <span className="font-mono text-[11px] text-sand">{Number(value.toFixed(3))}{unit}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 w-full cursor-pointer appearance-none rounded-full bg-sand/15 accent-wine"
      />
      {hint ? <span className="text-[10.5px] text-ink/40">{hint}</span> : null}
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
        className="h-9 rounded-md border border-sand/15 bg-black px-2.5 font-mono text-sm text-ink outline-none focus:border-wine focus:ring-2 focus:ring-wine/40"
      />
      {hint ? <span className="text-[10.5px] text-ink/40">{hint}</span> : null}
    </label>
  )
}

export function Text({ label, value, onChange, mono }: { label: string; value: string; onChange: (v: string) => void; mono?: boolean }) {
  return (
    <label className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <input
        value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false}
        className={`h-9 rounded-md border border-sand/15 bg-black px-2.5 text-sm text-ink outline-none focus:border-wine focus:ring-2 focus:ring-wine/40 ${mono ? 'font-mono' : ''}`}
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
        className="h-9 rounded-md border border-sand/15 bg-black px-2 text-sm text-ink outline-none focus:border-wine"
      >
        {options.map(([v, l]) => <option key={v} value={v} className="bg-black">{l}</option>)}
      </select>
    </label>
  )
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-xs text-ink/75">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="size-3.5 accent-wine" />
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
          className={`h-7 min-w-8 rounded-md px-2 font-mono text-[11px] uppercase transition ${value === v ? 'bg-wine text-sand' : 'border border-sand/15 text-ink/60 hover:border-sand/40'}`}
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
            className="h-7 w-9 cursor-pointer rounded border border-sand/20 bg-black"
            aria-label={`Cor ${i + 1}`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        {SWATCHES.map((c) => (
          <button
            key={c} type="button" aria-label={c}
            onClick={() => onChange(multi ? [...value.slice(-1), c] : [c])}
            className="size-5 rounded-sm border border-sand/20 transition hover:scale-110"
            style={{ background: c }}
          />
        ))}
      </div>
    </div>
  )
}

export function SmallButton({ children, onClick, tone = 'ghost', disabled, title }: { children: ReactNode; onClick?: () => void; tone?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; title?: string }) {
  const look =
    tone === 'primary' ? 'bg-wine text-sand hover:bg-[#99002a] shadow-[0_8px_30px_-12px_rgb(128_0_32/0.9)]'
      : tone === 'danger' ? 'border border-wine/70 text-sand hover:bg-wine/30'
        : 'border border-sand/20 text-sand hover:border-sand/50 hover:bg-sand/5'
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title}
      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-3 font-mono text-[11px] uppercase tracking-[0.12em] transition disabled:opacity-40 ${look}`}>
      {children}
    </button>
  )
}
