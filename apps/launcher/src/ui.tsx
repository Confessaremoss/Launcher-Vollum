import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`relative rounded-[2px] border border-sand/10 bg-[#070707] p-3 ${className}`}>{children}</section>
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
        className="rounded-[2px] h-8 border border-sand/15 bg-black px-2 text-sm normal-case tracking-normal text-sand placeholder:text-sand/30 outline-none focus:border-wine"
      />
    </label>
  )
}

export function Button({ variant = 'primary', className = '', ...props }: { variant?: 'primary' | 'ghost' } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const look =
    variant === 'primary'
      ? 'bg-wine text-sand hover:bg-[#99002a]'
      : 'border border-sand/20 text-sand hover:border-sand/40 hover:bg-sand/5'
  return <button {...props} className={`inline-flex h-8 items-center justify-center rounded-[2px] px-3 text-xs font-medium transition-colors disabled:opacity-40 ${look} ${className}`} />
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null
  return <p role="alert" className="text-xs text-champagne">{children}</p>
}

export function Badge({ children, tone = 'wine' }: { children: ReactNode; tone?: 'wine' | 'muted' | 'beige' }) {
  const look = tone === 'wine' ? 'border-wine bg-wine text-sand' : tone === 'beige' ? 'border-sand/30 bg-sand/10 text-sand' : 'border-sand/15 text-sand/50'
  return <span className={`inline-flex items-center rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] ${look}`}>{children}</span>
}

/** Logo original do VELLUM (só nas telas de entrada). */
export function VellumLogo({ className = '' }: { className?: string }) {
  return <img src="/vellum-logo.png" alt="" aria-hidden="true" draggable={false} className={`select-none object-contain ${className}`} />
}

/** Assinatura VELLUM: só o nome espaçado em bege e um subtítulo técnico. Sem ícone, sem brilho. */
export function Wordmark({ size = 'sm', sub }: { size?: 'sm' | 'lg'; sub?: string }) {
  const big = size === 'lg'
  return (
    <span className="inline-flex min-w-0 items-center">
      <span className="flex min-w-0 flex-col justify-center">
        <span className={`whitespace-nowrap font-medium uppercase text-sand ${big ? 'text-[26px] leading-none tracking-[0.48em]' : 'text-[12px] leading-none tracking-[0.4em]'}`}>Vellum</span>
        {sub ? <span className={`truncate font-mono uppercase text-sand/45 ${big ? 'mt-2 text-[10px] tracking-[0.32em]' : 'mt-1 text-[8.5px] tracking-[0.22em]'}`}>{sub}</span> : null}
      </span>
    </span>
  )
}

/** Fundo de entrada: grade arquitetônica quase invisível e uma luz bordô bem fraca. */
export function StudioBackdrop() {
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(#ECD3B5_1px,transparent_1px),linear-gradient(90deg,#ECD3B5_1px,transparent_1px)] [background-size:48px_48px]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 [background:radial-gradient(60%_50%_at_50%_45%,rgba(128,0,32,0.14),transparent_70%)]" />
    </>
  )
}
