'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { useInView } from './reveal'

const steps = [
  { t: 'Instale e conecte', d: 'Baixe o launcher, clique em entrar e aprove a conexão pelo site com o código que aparece na tela.' },
  { t: 'Ative sua licença no seu PC', d: 'Resgate sua key ou peça um plano. A licença fica presa ao hardware deste computador.' },
  { t: 'Crie e exporte', d: 'Abra a arma, anime, configure e exporte a pasta pronta para colocar no servidor.' },
]

const SEGMENT_MS = 1400

export function FlowSteps() {
  const [ref, inView] = useInView<HTMLOListElement>(0.35)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    if (!inView) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setProgress(100)
      return
    }
    const start = performance.now() + 300
    const total = SEGMENT_MS * 3
    let raf = 0
    const tick = (now: number) => {
      const p = Math.min(100, Math.max(0, ((now - start) / total) * 100))
      setProgress(p)
      if (p < 100) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [inView])

  const lineFill = Math.min(100, (progress / 100) * 150)

  return (
    <div>
      <div className="mb-10 flex items-center gap-4">
        <div className="h-1 w-48 overflow-hidden rounded-full bg-sand/10">
          <div className="h-full rounded-full bg-[linear-gradient(90deg,#800020,#ecd3b5)]" style={{ width: `${progress}%` }} />
        </div>
        <span className="font-mono text-xs tabular-nums text-sand/70" aria-hidden="true">
          {progress >= 100 ? 'PRONTO PARA DISPARAR' : `CARREGANDO ${Math.round(progress)}%`}
        </span>
      </div>

      <ol ref={ref} className="relative grid gap-10 md:grid-cols-3 md:gap-6">
        <div aria-hidden="true" className="absolute left-6 top-6 hidden h-px w-[calc(66.666%+16px)] bg-sand/10 md:block">
          <div className="h-full bg-[linear-gradient(90deg,#800020,#ecd3b5)] shadow-[0_0_12px_rgb(128_0_32)]" style={{ width: `${lineFill}%` }} />
        </div>
        <div aria-hidden="true" className="absolute bottom-24 left-6 top-6 w-px bg-sand/10 md:hidden">
          <div className="w-full bg-[linear-gradient(180deg,#800020,#ecd3b5)]" style={{ height: `${lineFill}%` }} />
        </div>

        {steps.map((s, i) => {
          const segStart = (i / 3) * 100
          const segEnd = ((i + 1) / 3) * 100
          const done = progress >= segEnd
          const loading = progress > segStart && !done
          const local = loading ? (progress - segStart) / (segEnd - segStart) : done ? 1 : 0
          return (
            <li key={s.t} className="relative flex flex-col gap-5 pl-20 md:pl-0">
              <span className="absolute left-0 top-0 grid size-12 place-items-center md:relative">
                <svg viewBox="0 0 48 48" aria-hidden="true" className="absolute inset-0 -rotate-90">
                  <circle cx="24" cy="24" r="22" fill="#000" stroke="rgb(236 211 181 / 0.15)" strokeWidth="1.5" />
                  <circle
                    cx="24"
                    cy="24"
                    r="22"
                    fill="none"
                    stroke="#800020"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeDasharray={138.2}
                    strokeDashoffset={138.2 * (1 - local)}
                  />
                </svg>
                <span
                  className={cn(
                    'relative grid size-12 place-items-center rounded-full font-mono text-sm font-bold transition-all duration-500',
                    done ? 'bg-wine text-sand shadow-[0_0_30px_-2px_rgb(128_0_32)]' : loading ? 'text-sand' : 'text-sand/35',
                  )}
                >
                  {done ? (
                    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  ) : (
                    i + 1
                  )}
                </span>
              </span>
              <div className={cn('flex flex-col gap-3 transition-all duration-700', progress > segStart || done ? 'opacity-100' : 'translate-y-2 opacity-40')}>
                <div className="flex items-center gap-3">
                  <h3 className="text-xl font-semibold text-sand">{s.t}</h3>
                  {loading ? (
                    <span aria-hidden="true" className="vl-spin size-3.5 rounded-full border-2 border-wine border-t-transparent" />
                  ) : null}
                </div>
                <p className="max-w-xs text-sm leading-relaxed text-ink/60">{s.d}</p>
                <span className={cn('font-mono text-[10.5px] uppercase tracking-[0.18em]', done ? 'text-sand/70' : 'text-ink/30')}>
                  {done ? 'Concluído' : loading ? 'Em andamento' : 'Aguardando'}
                </span>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
