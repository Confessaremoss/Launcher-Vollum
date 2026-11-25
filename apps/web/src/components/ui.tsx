import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`relative rounded-xl border border-sand/10 bg-[linear-gradient(180deg,rgb(236_211_181/0.035),rgb(0_0_0/0))] p-6 ${className}`}>{children}</section>
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.24em] text-sand/60"><span aria-hidden="true" className="h-px w-6 bg-wine" />{children}</p>
}

export function Title({ children }: { children: ReactNode }) {
  return <h1 className="text-balance text-3xl font-bold tracking-tight text-sand md:text-4xl">{children}</h1>
}

export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-2 text-xs font-medium uppercase tracking-[0.14em] text-sand/70">
      {label}
      <input
        {...props}
        className="h-11 rounded-md border border-sand/15 bg-black px-3.5 text-sm normal-case tracking-normal text-ink placeholder:text-ink/30 transition-colors hover:border-sand/30 focus:border-wine focus:outline-none focus:ring-2 focus:ring-wine/40"
      />
    </label>
  )
}

export function Select({ label, children, ...props }: { label: string; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className="flex flex-col gap-2 text-xs font-medium uppercase tracking-[0.14em] text-sand/70">
      {label}
      <select
        {...props}
        className="h-11 rounded-md border border-sand/15 bg-black px-3.5 text-sm normal-case tracking-normal text-ink placeholder:text-ink/30 transition-colors hover:border-sand/30 focus:border-wine focus:outline-none focus:ring-2 focus:ring-wine/40"
      >
        {children}
      </select>
    </label>
  )
}

const LOOK = {
  primary: 'bg-wine text-sand hover:bg-[#99002a] shadow-[0_0_0_1px_rgb(236_211_181/0.12)_inset,0_8px_30px_-10px_rgb(128_0_32/0.9)]',
  ghost: 'border border-sand/20 text-sand hover:border-sand/50 hover:bg-sand/5',
  danger: 'border border-wine text-sand hover:bg-wine/30',
} as const

export function Button({ variant = 'primary', className = '', ...props }: { variant?: keyof typeof LOOK } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 text-sm font-medium transition-all duration-200 disabled:opacity-50 ${LOOK[variant]} ${className}`} />
}

/** Estilo de botão para <Link>. */
export const linkButton = (variant: keyof typeof LOOK = 'primary') => `inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-md px-5 text-sm font-medium transition-all duration-200 ${LOOK[variant]}`

export function Badge({ children, tone = 'wine' }: { children: ReactNode; tone?: 'wine' | 'muted' | 'beige' }) {
  const look = tone === 'wine' ? 'border-wine bg-wine text-sand' : tone === 'beige' ? 'border-sand/30 bg-sand/15 text-sand' : 'border-ink/15 text-ink/50'
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.14em] ${look}`}>{children}</span>
}

export function FormMessage({ children, tone = 'error' }: { children?: ReactNode; tone?: 'error' | 'info' }) {
  if (!children) return null
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={tone === 'error' ? 'rounded-md border border-wine/60 bg-wine/15 px-3 py-2 text-sm text-sand' : 'text-sm text-ink/70'}>
      {children}
    </p>
  )
}
