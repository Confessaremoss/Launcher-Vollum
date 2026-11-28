import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`relative rounded-sm border border-sand/10 bg-[#070707] p-3 ${className}`}>{children}</section>
}

export function Title({ children }: { children: ReactNode }) {
  return <h1 className="text-lg font-semibold tracking-tight text-sand">{children}</h1>
}

export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1 text-[10.5px] font-medium uppercase tracking-[0.12em] text-sand/70">
      {label}
      <input
        {...props}
        className="rounded-sm h-8 border border-sand/15 bg-black px-2 text-sm normal-case tracking-normal text-sand placeholder:text-sand/30 outline-none focus:border-wine"
      />
    </label>
  )
}

export function Button({ variant = 'primary', className = '', ...props }: { variant?: 'primary' | 'ghost' } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const look =
    variant === 'primary'
      ? 'bg-wine text-sand hover:bg-[#99002a]'
      : 'border border-sand/20 text-sand hover:border-sand/40 hover:bg-sand/5'
  return <button {...props} className={`inline-flex h-8 items-center justify-center rounded-sm px-3 text-xs font-medium transition-colors disabled:opacity-40 ${look} ${className}`} />
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null
  return <p role="alert" className="text-xs text-champagne">{children}</p>
}

export function Badge({ children, tone = 'wine' }: { children: ReactNode; tone?: 'wine' | 'muted' | 'beige' }) {
  const look = tone === 'wine' ? 'border-wine bg-wine text-sand' : tone === 'beige' ? 'border-sand/30 bg-sand/10 text-sand' : 'border-sand/15 text-sand/50'
  return <span className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] ${look}`}>{children}</span>
}

/** Assinatura VELLUM: tipografia espaçada em bege e um filete bordô. Sem imagem, sem brilho. */
export function Wordmark({ size = 'sm', sub }: { size?: 'sm' | 'lg'; sub?: string }) {
  const big = size === 'lg'
  return (
    <span className="inline-flex items-stretch gap-3">
      <span aria-hidden="true" className={`w-px bg-wine ${big ? 'my-1' : ''}`} />
      <span className="flex flex-col justify-center">
        <span className={`font-medium uppercase text-sand ${big ? 'text-[28px] tracking-[0.5em]' : 'text-[12px] tracking-[0.42em]'}`}>Vellum</span>
        {sub ? <span className={`font-mono uppercase text-sand/40 ${big ? 'mt-1.5 text-[10.5px] tracking-[0.3em]' : 'text-[9px] tracking-[0.24em]'}`}>{sub}</span> : null}
      </span>
    </span>
  )
}
