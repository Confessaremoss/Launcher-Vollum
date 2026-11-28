import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import { btn } from './app/buttons'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`relative rounded-none border border-sand/10 bg-ink-900 p-3.5 ${className}`}>{children}</section>
}

export function Title({ children }: { children: ReactNode }) {
  return <h1 className="text-lg font-semibold tracking-tight text-sand">{children}</h1>
}

export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-[0.12em] text-sand/75">
      {label}
      <input
        {...props}
        className="h-7 rounded-[2px] border border-sand/20 bg-ink-800 px-2 text-sm normal-case tracking-normal text-sand placeholder:text-sand/35 outline-none focus:border-sand"
      />
    </label>
  )
}

export function Button({ variant = 'primary', size = 'md', className = '', ...props }: { variant?: 'primary' | 'ghost' | 'accent'; size?: 'md' | 'lg' } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`${btn(variant === 'ghost' ? 'secondary' : variant, size)} ${className}`} />
}

/** Erro: borda #99002A + filete bordô de 2px, texto bege. */
export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null
  return <p role="alert" className="border border-wine-hover px-2 py-1 text-xs text-sand shadow-[inset_2px_0_0_#800020]">{children}</p>
}

export function Badge({ children, tone = 'wine' }: { children: ReactNode; tone?: 'wine' | 'muted' | 'beige' }) {
  const look = tone === 'wine' ? 'border-wine bg-wine text-sand' : tone === 'beige' ? 'border-wine text-sand' : 'border-sand/20 text-sand/75'
  return <span className={`inline-flex h-4 shrink-0 items-center whitespace-nowrap rounded-[2px] border px-1.5 font-mono text-[10px] uppercase tracking-wide ${look}`}>{children}</span>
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
        <span className={`whitespace-nowrap font-medium uppercase text-sand ${big ? 'font-mono text-[30px] leading-none tracking-[0.62em]' : 'text-[12px] leading-none tracking-[0.4em]'}`}>Vellum</span>
        {sub ? <span className={`truncate font-mono uppercase text-sand/55 ${big ? 'mt-2 text-[10px] tracking-[0.32em]' : 'mt-1 text-[8.5px] tracking-[0.22em]'}`}>{sub}</span> : null}
      </span>
    </span>
  )
}

/** Fundo de entrada: grade arquitetônica quase invisível e uma luz bordô bem fraca. */
export function StudioBackdrop() {
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.15] [background-image:linear-gradient(#ECD3B5_1px,transparent_1px),linear-gradient(90deg,#ECD3B5_1px,transparent_1px)] [background-size:64px_64px]" />
    </>
  )
}
