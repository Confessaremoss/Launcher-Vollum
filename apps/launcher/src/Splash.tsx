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
      <div className="relative flex flex-col items-center gap-7">
        <img src="/brand/vellum-logo.png" alt="" aria-hidden="true" className="vl-splash-logo h-24 w-auto" />
        <p aria-label="VELLUM" className="flex gap-[0.42em] pl-[0.42em] text-4xl font-black text-sand">
          {NAME.split('').map((ch, i) => (
            <span key={i} aria-hidden="true" className="vl-splash-letter" style={{ animationDelay: `${600 + i * 140}ms` }}>{ch}</span>
          ))}
        </p>
        <span aria-hidden="true" className="vl-splash-line h-px w-48 bg-wine" />
        <p className="vl-splash-sub text-sm tracking-[0.12em] text-ink/50">Ferramentas para criadores de FiveM</p>
      </div>
    </div>
  )
}
