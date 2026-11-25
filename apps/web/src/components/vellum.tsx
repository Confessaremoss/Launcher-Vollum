import Image from 'next/image'
import { Link } from '@/i18n/navigation'
import { cn } from '@/lib/utils'

export const btn = {
  base: 'inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-all duration-200 disabled:opacity-50 whitespace-nowrap',
  primary:
    'bg-wine text-sand px-4 h-10 hover:bg-[#99002a] shadow-[0_0_0_1px_rgb(236_211_181/0.12)_inset,0_8px_30px_-10px_rgb(128_0_32/0.9)]',
  outline: 'border border-sand/20 text-sand px-4 h-10 hover:border-sand/50 hover:bg-sand/5',
  ghost: 'text-ink/75 px-3 h-10 hover:text-sand',
  danger: 'border border-wine text-sand px-4 h-10 hover:bg-wine/30',
  sm: 'h-8 px-3 text-xs',
}

export function Logo({ className, href = '/' }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn('group inline-flex items-center gap-2.5', className)} aria-label="VELLUM, início">
      <Image
        src="/brand/vellum-logo.png"
        alt=""
        aria-hidden="true"
        width={512}
        height={248}
        priority
        className="h-6 w-auto drop-shadow-[0_0_10px_rgb(128_0_32/0.55)] transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-105"
      />
      <span className="text-[15px] font-black tracking-[0.28em] text-sand">VELLUM</span>
    </Link>
  )
}

type Tone = 'wine' | 'sand' | 'outline' | 'muted' | 'revoked'

export function Badge({ tone = 'outline', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  const tones: Record<Tone, string> = {
    wine: 'bg-wine text-sand border-wine',
    sand: 'bg-sand/15 text-sand border-sand/30',
    outline: 'border-sand/25 text-sand/90',
    muted: 'border-ink/15 text-ink/50',
    revoked: 'border-wine/70 text-sand/70 line-through decoration-wine/80',
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.14em]',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export function Card({ className, children, glow }: { className?: string; children: React.ReactNode; glow?: boolean }) {
  return (
    <div
      className={cn(
        'relative rounded-xl border border-sand/10 bg-[linear-gradient(180deg,rgb(236_211_181/0.035),rgb(0_0_0/0))] p-6',
        glow && 'border-wine/50 shadow-[0_0_60px_-20px_rgb(128_0_32/0.8)]',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn('flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.24em] text-sand/60', className)}>
      <span aria-hidden="true" className="h-px w-6 bg-wine" />
      {children}
    </p>
  )
}

export function Field({
  label,
  id,
  hint,
  className,
  mono,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; id: string; hint?: React.ReactNode; mono?: boolean }) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label htmlFor={id} className="text-xs font-medium uppercase tracking-[0.14em] text-sand/70">
        {label}
      </label>
      <input
        id={id}
        className={cn(
          'h-11 rounded-md border border-sand/15 bg-black px-3.5 text-sm text-ink placeholder:text-ink/30 transition-colors hover:border-sand/30 focus:border-wine focus:outline-none focus:ring-2 focus:ring-wine/40',
          mono && 'font-mono tracking-[0.12em]',
        )}
        {...props}
      />
      {hint ? <p className="text-xs leading-relaxed text-ink/50">{hint}</p> : null}
    </div>
  )
}

export function Select({
  label,
  id,
  options,
  className,
  defaultValue,
}: {
  label: string
  id: string
  options: string[]
  className?: string
  defaultValue?: string
}) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label htmlFor={id} className="text-xs font-medium uppercase tracking-[0.14em] text-sand/70">
        {label}
      </label>
      <select
        id={id}
        defaultValue={defaultValue}
        className="h-11 appearance-none rounded-md border border-sand/15 bg-black bg-[linear-gradient(45deg,transparent_50%,#ecd3b5_50%),linear-gradient(135deg,#ecd3b5_50%,transparent_50%)] bg-[length:5px_5px,5px_5px] bg-[position:calc(100%-18px)_50%,calc(100%-13px)_50%] bg-no-repeat px-3.5 text-sm text-ink focus:border-wine focus:outline-none focus:ring-2 focus:ring-wine/40"
      >
        {options.map((o) => (
          <option key={o} className="bg-black">
            {o}
          </option>
        ))}
      </select>
    </div>
  )
}

export function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <header className="mb-10 flex flex-col gap-6 border-b border-sand/10 pb-8 md:flex-row md:items-end md:justify-between">
      <div className="flex flex-col gap-3">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="text-balance text-3xl font-bold tracking-tight text-sand md:text-4xl">{title}</h1>
        {description ? <p className="max-w-xl text-pretty leading-relaxed text-ink/60">{description}</p> : null}
      </div>
      {action}
    </header>
  )
}

export function MaskedKey({ suffix }: { suffix: string }) {
  return (
    <span className="font-mono text-sm tracking-[0.1em] text-sand">
      VLM-<span className="text-ink/30">····-····-····</span>-{suffix}
    </span>
  )
}
