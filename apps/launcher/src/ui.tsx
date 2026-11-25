import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`relative rounded-xl border border-sand/10 bg-[linear-gradient(180deg,rgb(236_211_181/0.035),rgb(0_0_0/0))] p-6 ${className}`}>{children}</section>
}

export function Title({ children }: { children: ReactNode }) {
  return <h1 className="text-3xl font-bold tracking-tight text-sand">{children}</h1>
}

export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-2 text-xs font-medium uppercase tracking-[0.14em] text-sand/70">
      {label}
      <input
        {...props}
        className="rounded-lg h-11 border border-sand/15 bg-black px-3.5 text-sm normal-case tracking-normal text-ink placeholder:text-ink/30 outline-none focus:border-wine focus:ring-2 focus:ring-wine/40"
      />
    </label>
  )
}

export function Button({ variant = 'primary', className = '', ...props }: { variant?: 'primary' | 'ghost' } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const look =
    variant === 'primary'
      ? 'bg-wine text-sand hover:bg-[#99002a] shadow-[0_0_0_1px_rgb(236_211_181/0.12)_inset,0_8px_30px_-10px_rgb(128_0_32/0.9)]'
      : 'border border-sand/20 text-sand hover:border-sand/50 hover:bg-sand/5'
  return <button {...props} className={`inline-flex h-10 items-center justify-center rounded-md px-4 text-sm font-medium transition-all disabled:opacity-40 ${look} ${className}`} />
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null
  return <p role="alert" className="text-sm text-champagne">{children}</p>
}

export function Badge({ children, tone = 'wine' }: { children: ReactNode; tone?: 'wine' | 'muted' | 'beige' }) {
  const look = tone === 'wine' ? 'border-wine bg-wine text-sand' : tone === 'beige' ? 'border-sand/30 bg-sand/15 text-sand' : 'border-ink/15 text-ink/50'
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.14em] ${look}`}>{children}</span>
}

// Controles compactos reexportados para as telas do estúdio.
export { Section, SmallButton, Text, Pick, Toggle } from '../animator/controls'
