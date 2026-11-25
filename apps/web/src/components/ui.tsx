import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-champagne/10 bg-wine/[0.06] p-6 ${className}`}>{children}</section>
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-[11px] font-medium tracking-[0.35em] text-wine uppercase brightness-150">{children}</p>
}

export function Title({ children }: { children: ReactNode }) {
  return <h1 className="text-2xl font-semibold tracking-tight text-champagne">{children}</h1>
}

export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-2 text-sm text-silver/70">
      {label}
      <input
        {...props}
        className="rounded-lg border border-champagne/15 bg-black px-3 py-2 text-silver outline-none focus:border-wine focus:ring-2 focus:ring-wine/40"
      />
    </label>
  )
}

export function Select({ label, children, ...props }: { label: string; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className="flex flex-col gap-2 text-sm text-silver/70">
      {label}
      <select
        {...props}
        className="rounded-lg border border-champagne/15 bg-black px-3 py-2 text-silver outline-none focus:border-wine focus:ring-2 focus:ring-wine/40"
      >
        {children}
      </select>
    </label>
  )
}

const LOOK = {
  primary: 'bg-wine text-champagne shadow-[0_0_24px_-6px] shadow-wine hover:brightness-125',
  ghost: 'border border-champagne/20 text-silver/80 hover:border-wine hover:text-champagne',
  danger: 'border border-wine/60 text-champagne hover:bg-wine/30',
} as const

export function Button({ variant = 'primary', className = '', ...props }: { variant?: keyof typeof LOOK } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`rounded-lg px-4 py-2 text-sm font-medium transition disabled:opacity-40 ${LOOK[variant]} ${className}`} />
}

/** Estilo de botão para <Link>. */
export const linkButton = (variant: keyof typeof LOOK = 'primary') => `inline-flex items-center justify-center rounded-lg px-5 py-2.5 text-sm font-medium transition ${LOOK[variant]}`

export function Badge({ children, tone = 'wine' }: { children: ReactNode; tone?: 'wine' | 'muted' | 'beige' }) {
  const look = tone === 'wine' ? 'border-wine/60 bg-wine/20 text-champagne' : tone === 'beige' ? 'border-champagne/40 text-champagne' : 'border-silver/15 text-silver/60'
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.15em] uppercase ${look}`}>{children}</span>
}

export function FormMessage({ children, tone = 'error' }: { children?: ReactNode; tone?: 'error' | 'info' }) {
  if (!children) return null
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={tone === 'error' ? 'text-sm text-champagne' : 'text-sm text-silver/70'}>
      {children}
    </p>
  )
}
