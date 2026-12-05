import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import { btn } from './app/buttons'
import { tr } from './i18n'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`vl-cut relative border border-line bg-ink-800 p-3.5 ${className}`}>{children}</section>
}

export function Title({ children }: { children: ReactNode }) {
  return <h1 className="text-sm font-semibold text-sand">{children}</h1>
}

/** Topo de página (44px). */
export function PageHeader({ title, meta, right }: { title: string; meta?: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex h-11 shrink-0 items-center gap-3 border-b border-sand/10 px-6">
      <h1 className="shrink-0 whitespace-nowrap text-sm font-semibold text-sand">{title}</h1>
      {meta ? <span className="min-w-0 truncate font-mono text-[11px] tabular-nums text-sand/55">{meta}</span> : null}
      {right ? <span className="ml-auto flex shrink-0 items-center gap-2">{right}</span> : null}
    </header>
  )
}

/** Cabeçalho de seção (28px): mono 10px, caixa alta, 0.16em. */
export function SectionHeader({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-b border-sand/10 px-3">
      <span className="min-w-0 truncate font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{children}</span>
      {right ? <span className="shrink-0 whitespace-nowrap font-mono text-[10px] tabular-nums text-sand/55">{right}</span> : null}
    </div>
  )
}

/** Bloco com cabeçalho de seção: bg-ink-900, borda 1px, sem raio. */
export function Panel({ title, right, accent, className = '', children }: { title: ReactNode; right?: ReactNode; accent?: boolean; className?: string; children: ReactNode }) {
  return (
    <section className={`vl-cut border border-line bg-ink-800 ${accent ? 'border-l-2 border-l-sand' : ''} ${className}`}>
      <SectionHeader right={right}>{title}</SectionHeader>
      {children}
    </section>
  )
}

/** Cabeçalho numerado dos passos (Explorer e Cloth Studio). */
export function StepHeader({ n, children, right }: { n: number; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex h-7 shrink-0 items-center gap-2 border-b border-sand/10 px-3">
      <span className="vl-cut-sm inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center border border-line bg-ink-800 font-mono text-[10px] font-medium text-sand">{n}</span>
      <span className="min-w-0 truncate font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{children}</span>
      {right ? <span className="ml-auto shrink-0">{right}</span> : null}
    </div>
  )
}

export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-[0.12em] text-sand/75">
      {label}
      <input
        {...props}
        className="vl-cut-sm h-7 border border-line bg-ink-800 px-2 text-sm normal-case tracking-normal text-sand placeholder:text-sand/35 outline-none transition-colors focus:border-sand"
      />
    </label>
  )
}

export function Button({ variant = 'primary', size = 'md', className = '', ...props }: { variant?: 'primary' | 'ghost' | 'accent'; size?: 'md' | 'lg' } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`${btn(variant === 'ghost' ? 'secondary' : variant, size)} ${className}`} />
}

/** Erro: borda cinza + filete branco de 2px. */
export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null
  return <p role="alert" className="vl-pop border border-wine-hover px-2 py-1 text-xs text-sand shadow-[inset_2px_0_0_#FFFFFF]">{children}</p>
}

export function Badge({ children, tone = 'wine' }: { children: ReactNode; tone?: 'wine' | 'muted' | 'beige' }) {
  const look = tone === 'wine' ? 'border-wine bg-wine text-sand' : tone === 'beige' ? 'border-wine text-sand' : 'border-sand/20 text-sand/75'
  return <span className={`vl-cut-sm inline-flex h-4 shrink-0 items-center whitespace-nowrap border px-1.5 font-mono text-[10px] uppercase tracking-wide ${look}`}>{children}</span>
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
        <span className={`whitespace-nowrap font-medium uppercase text-sand ${big ? 'font-mono text-[30px] leading-none tracking-[0.62em]' : 'text-[12px] leading-none tracking-[0.4em]'}`}>{tr('Vellum')}</span>
        {sub ? <span className={`truncate font-mono uppercase text-sand/55 ${big ? 'mt-2 text-[10px] tracking-[0.32em]' : 'mt-1 text-[8.5px] tracking-[0.22em]'}`}>{sub}</span> : null}
      </span>
    </span>
  )
}

/** Fundo de entrada: grade arquitetônica quase invisível e uma luz bordô bem fraca. */
export function StudioBackdrop() {
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.05] [background-image:linear-gradient(#FFFFFF_1px,transparent_1px),linear-gradient(90deg,#FFFFFF_1px,transparent_1px)] [background-size:64px_64px]" />
    </>
  )
}
