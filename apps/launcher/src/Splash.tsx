import { useEffect, useState } from 'react'

const NAME = 'VELLUM'

/** Abertura sóbria: o nome VELLUM entra letra por letra ao lado de um filete bordô. Some em ~1,8 s. */
export function Splash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const a = setTimeout(() => setLeaving(true), reduce ? 300 : 1500)
    const b = setTimeout(onDone, reduce ? 500 : 1900)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [onDone])
  return (
    <div className={`vl-splash fixed inset-0 z-[100] grid place-items-center bg-black ${leaving ? 'vl-splash-out' : ''}`}>
      <div className="vl-splash-sub flex flex-col items-start">
        <p aria-label="VELLUM" className="flex items-stretch gap-4">
          <span aria-hidden="true" className="vl-splash-line w-px origin-top bg-wine" />
          <span className="text-[34px] font-medium uppercase tracking-[0.5em] text-sand">
            {NAME.split('').map((ch, i) => (
              <span key={i} aria-hidden="true" className="vl-splash-letter" style={{ animationDelay: `${200 + i * 70}ms` }}>{ch}</span>
            ))}
          </span>
        </p>
        <span aria-hidden="true" className="mt-5 h-px w-full bg-sand/10" />
        <p className="mt-3 font-mono text-[10.5px] uppercase tracking-[0.3em] text-sand/40">Ferramentas para criadores de FiveM</p>
      </div>
    </div>
  )
}
