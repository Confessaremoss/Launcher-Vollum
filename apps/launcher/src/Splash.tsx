import { useEffect, useState } from 'react'

const NAME = 'VELLUM'

/** Abertura: o logo acende e o nome VELLUM aparece letra por letra. Some sozinho depois de ~2,6 s. */
export function Splash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const a = setTimeout(() => setLeaving(true), reduce ? 300 : 2300)
    const b = setTimeout(onDone, reduce ? 500 : 2900)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [onDone])
  return (
    <div className={`vl-splash fixed inset-0 z-[100] grid place-items-center overflow-hidden bg-black ${leaving ? 'vl-splash-out' : ''}`}>
      <div aria-hidden="true" className="grain pointer-events-none absolute inset-0 [mask-image:radial-gradient(circle_at_center,black,transparent_60%)]" />
      <div aria-hidden="true" className="vl-splash-glow pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-wine/40 blur-[140px]" />
      <div className="relative flex flex-col items-center gap-7">
        <img src="/brand/vellum-logo.png" alt="" aria-hidden="true" className="vl-splash-logo h-28 w-auto drop-shadow-[0_0_40px_rgb(128_0_32/0.9)]" />
        <p aria-label="VELLUM" className="flex gap-[0.42em] pl-[0.42em] text-4xl font-black text-sand">
          {NAME.split('').map((ch, i) => (
            <span key={i} aria-hidden="true" className="vl-splash-letter" style={{ animationDelay: `${600 + i * 140}ms` }}>{ch}</span>
          ))}
        </p>
        <span aria-hidden="true" className="vl-splash-line h-px w-48 bg-[linear-gradient(90deg,transparent,#800020,#ECD3B5,#800020,transparent)]" />
        <p className="vl-splash-sub font-mono text-[11px] uppercase tracking-[0.4em] text-ink/45">Estúdio de armas para FiveM</p>
      </div>
    </div>
  )
}
