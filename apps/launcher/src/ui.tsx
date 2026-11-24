import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-champagne/15 bg-silver/[0.03] p-6 ${className}`}>{children}</section>
}

export function Title({ children }: { children: ReactNode }) {
  return <h1 className="text-xl font-light tracking-[0.25em] text-champagne uppercase">{children}</h1>
}

export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-2 text-sm text-silver/70">
      {label}
      <input
        {...props}
        className="rounded-lg border border-silver/15 bg-black px-3 py-2 text-silver outline-none focus:border-champagne/60"
      />
    </label>
  )
}

export function Button({ variant = 'primary', className = '', ...props }: { variant?: 'primary' | 'ghost' } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const look =
    variant === 'primary'
      ? 'bg-champagne text-black hover:bg-champagne/90'
      : 'border border-silver/20 text-silver/80 hover:border-champagne/50 hover:text-champagne'
  return <button {...props} className={`rounded-lg px-4 py-2 text-sm font-medium transition disabled:opacity-40 ${look} ${className}`} />
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null
  return <p role="alert" className="text-sm text-champagne">{children}</p>
}
