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

/** Emblema VELLUM: monograma "V" com corte de precisão, moldura de 1px e o vértice em bordô. */
export function VellumMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className={className} shapeRendering="geometricPrecision">
      <rect x="0.5" y="0.5" width="47" height="47" fill="none" stroke="#ECD3B5" strokeOpacity="0.35" />
      <path d="M9 11 H17 L24 30.5 L31 11 H39" fill="none" stroke="#ECD3B5" strokeWidth="1.6" strokeLinecap="square" strokeLinejoin="miter" />
      {/* corte: a perna direita não encosta no vértice */}
      <path d="M13 11 L22.2 36.5" fill="none" stroke="#ECD3B5" strokeWidth="3.2" strokeLinecap="butt" />
      <path d="M35 11 L27.4 32" fill="none" stroke="#ECD3B5" strokeWidth="3.2" strokeLinecap="butt" />
      <rect x="22.4" y="35.6" width="3.2" height="3.2" fill="#800020" />
      <path d="M6 42 H42" stroke="#ECD3B5" strokeOpacity="0.25" />
    </svg>
  )
}

/** Assinatura VELLUM: emblema + nome espaçado em bege e subtítulo técnico. Sem brilho. */
export function Wordmark({ size = 'sm', sub }: { size?: 'sm' | 'lg'; sub?: string }) {
  const big = size === 'lg'
  return (
    <span className="inline-flex min-w-0 items-center gap-3">
      <VellumMark size={big ? 44 : 22} className="shrink-0" />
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
