import { Eyebrow } from '@/components/vellum'

export function AuthShell({
  eyebrow,
  title,
  description,
  children,
  footer,
  wide,
}: {
  eyebrow: string
  title: string
  description?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  wide?: boolean
}) {
  return (
    <section className="relative flex min-h-[calc(100svh-4rem)] items-center justify-center overflow-hidden px-5 pb-24 pt-32">
      <div aria-hidden="true" className="grain pointer-events-none absolute inset-0 [mask-image:radial-gradient(circle_at_center,black,transparent_65%)]" />
      <div aria-hidden="true" className="vl-glow pointer-events-none absolute left-1/2 top-1/3 h-80 w-[640px] -translate-x-1/2 rounded-full bg-wine/25 blur-[120px]" />
      <div className={`relative w-full ${wide ? 'max-w-xl' : 'max-w-md'}`}>
        <div className="rounded-2xl border border-sand/12 bg-black/80 p-8 shadow-[0_40px_120px_-50px_rgb(128_0_32/0.9)] backdrop-blur md:p-10">
          <div className="mb-8 flex flex-col gap-3">
            <Eyebrow>{eyebrow}</Eyebrow>
            <h1 className="text-balance text-3xl font-bold tracking-tight text-sand">{title}</h1>
            {description ? <div className="text-pretty text-sm leading-relaxed text-ink/60">{description}</div> : null}
          </div>
          {children}
        </div>
        {footer ? <div className="mt-6 text-center text-sm text-ink/55">{footer}</div> : null}
      </div>
    </section>
  )
}
