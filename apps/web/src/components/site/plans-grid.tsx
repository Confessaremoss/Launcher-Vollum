'use client'

import { Link } from '@/i18n/navigation'
import { useCallback, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, CircleCheck, Crown, ShieldCheck } from './icons'
import { plans } from '@/lib/plans-data'
import { btn } from '@/components/vellum'
import { cn } from '@/lib/utils'

const initialIndex = Math.max(0, plans.findIndex((p) => p.featured))

function relativeOffset(i: number, active: number, total: number) {
  let offset = (i - active + total) % total
  if (offset > total / 2) offset -= total
  return offset
}

export function PlansGrid() {
  const [active, setActive] = useState(initialIndex)
  const touchX = useRef<number | null>(null)

  const goTo = useCallback((i: number) => setActive((i + plans.length) % plans.length), [])

  return (
    <div
      className="relative"
      role="region"
      aria-roledescription="carrossel"
      aria-label="Planos"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') goTo(active + 1)
        if (e.key === 'ArrowLeft') goTo(active - 1)
      }}
      onTouchStart={(e) => {
        touchX.current = e.touches[0]?.clientX ?? null
      }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return
        const delta = (e.changedTouches[0]?.clientX ?? touchX.current) - touchX.current
        if (Math.abs(delta) > 40) goTo(active + (delta < 0 ? 1 : -1))
        touchX.current = null
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 [background-image:linear-gradient(rgb(236_211_181/0.04)_1px,transparent_1px),linear-gradient(90deg,rgb(236_211_181/0.04)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]"
      />
      <div aria-hidden="true" className="vl-glow pointer-events-none absolute left-1/2 top-1/2 size-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-wine/25 blur-[120px]" />

      <div className="relative grid justify-items-center overflow-hidden px-4 py-10 [grid-template-areas:'stack']">
        {plans.map((p, i) => {
          const offset = relativeOffset(i, active, plans.length)
          const isActive = offset === 0
          const isVisible = Math.abs(offset) <= 1
          const Icon = p.featured ? Crown : ShieldCheck
          return (
            <article
              key={p.id}
              aria-roledescription="slide"
              aria-label={`${i + 1} de ${plans.length}: ${p.id}`}
              aria-hidden={!isActive}
              onClick={() => !isActive && isVisible && goTo(i)}
              style={{ transform: `translateX(${offset * 108}%) scale(${isActive ? 1 : 0.9})` }}
              className={cn(
                'relative flex w-full max-w-[24rem] flex-col items-center rounded-2xl border px-7 pb-7 pt-10 text-center transition-all duration-500 ease-out [grid-area:stack]',
                isActive
                  ? 'z-10 border-wine bg-[#0d0a0b]/95 opacity-100 shadow-[0_0_60px_-20px_rgb(128_0_32/0.9)]'
                  : 'z-0 border-sand/10 bg-[#0d0a0b]/60 blur-[3px]',
                !isActive && isVisible && 'cursor-pointer opacity-35 hover:opacity-50',
                !isVisible && 'pointer-events-none opacity-0',
              )}
            >
              {p.featured ? (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-wine px-4 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-sand shadow-[0_0_24px_-4px_rgb(128_0_32)]">
                  Mais escolhido
                </span>
              ) : null}

              <Icon aria-hidden="true" strokeWidth={1.6} className={cn('size-10', p.featured ? 'text-sand' : 'text-sand/60')} />
              <h3 className="mt-4 font-mono text-2xl font-black uppercase tracking-[0.14em] text-sand">{p.id}</h3>
              <p className="mt-3 min-h-12 text-pretty text-sm leading-relaxed text-ink/65">{p.tagline}</p>

              <ul className="mt-7 flex w-full flex-1 flex-col gap-3.5 text-left">
                {p.items.map((it) => (
                  <li key={it} className="flex items-start gap-3 text-sm font-medium text-ink/90">
                    <CircleCheck aria-hidden="true" strokeWidth={1.8} className="mt-0.5 size-4 shrink-0 text-sand/80" />
                    {it}
                  </li>
                ))}
              </ul>

              <p className="mt-8 text-2xl font-bold text-sand">{p.price}</p>

              <Link
                href={p.id === 'FREE' ? '/cadastro' : '/painel/licencas'}
                tabIndex={isActive ? 0 : -1}
                className={cn(btn.base, btn.primary, 'mt-4 w-full gap-2 font-mono text-xs font-bold uppercase tracking-[0.14em]')}
              >
                {p.id === 'FREE' ? 'Começar grátis' : 'Quero este plano'}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
              <Link
                href="/precos"
                tabIndex={isActive ? 0 : -1}
                className="group mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-ink/55 transition-colors hover:text-sand"
              >
                Saiba mais
                <ArrowRight aria-hidden="true" className="size-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </article>
          )
        })}
      </div>

      <ArrowButton dir="prev" onClick={() => goTo(active - 1)} />
      <ArrowButton dir="next" onClick={() => goTo(active + 1)} />

      <div className="relative mt-2 flex items-center justify-center gap-2">
        {plans.map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Ver plano ${p.id}`}
            aria-current={i === active ? 'true' : undefined}
            className={cn('h-1.5 rounded-full transition-all duration-300', i === active ? 'w-8 bg-sand' : 'w-1.5 bg-sand/25 hover:bg-sand/50')}
          />
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        Plano {plans[active]?.id} selecionado
      </p>
    </div>
  )
}

function ArrowButton({ dir, onClick }: { dir: 'prev' | 'next'; onClick: () => void }) {
  const Icon = dir === 'prev' ? ChevronLeft : ChevronRight
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dir === 'prev' ? 'Plano anterior' : 'Próximo plano'}
      className={cn(
        'absolute top-[calc(50%-1rem)] z-20 grid size-12 -translate-y-1/2 place-items-center rounded-full border border-sand/15 bg-black/60 text-sand backdrop-blur transition-all hover:border-wine hover:shadow-[0_0_30px_-6px_rgb(128_0_32)] md:size-14',
        dir === 'prev' ? 'left-1 md:left-4' : 'right-1 md:right-4',
      )}
    >
      <Icon aria-hidden="true" className="size-6" />
    </button>
  )
}
