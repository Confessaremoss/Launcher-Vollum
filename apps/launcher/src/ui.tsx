import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-champagne/10 bg-wine/[0.07] p-6 ${className}`}>{children}</section>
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

export function Button({ variant = 'primary', className = '', ...props }: { variant?: 'primary' | 'ghost' } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const look =
    variant === 'primary'
      ? 'bg-wine text-champagne shadow-[0_0_24px_-6px] shadow-wine hover:brightness-125'
      : 'border border-champagne/20 text-silver/80 hover:border-wine hover:text-champagne'
  return <button {...props} className={`rounded-lg px-4 py-2 text-sm font-medium transition disabled:opacity-40 ${look} ${className}`} />
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null
  return <p role="alert" className="text-sm text-champagne">{children}</p>
}

export function Badge({ children, tone = 'wine' }: { children: ReactNode; tone?: 'wine' | 'muted' | 'beige' }) {
  const look = tone === 'wine' ? 'border-wine/60 bg-wine/20 text-champagne' : tone === 'beige' ? 'border-champagne/40 text-champagne' : 'border-silver/15 text-silver/60'
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.15em] uppercase ${look}`}>{children}</span>
}
