import { useEffect, useState } from 'react'
import { StudioBackdrop, VellumLogo } from './ui'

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
    <div className={`vl-splash fixed inset-0 z-[100] grid place-items-center overflow-hidden bg-black ${leaving ? 'vl-splash-out' : ''}`}>
      <StudioBackdrop />
      <div className="vl-splash-sub relative flex flex-col items-center px-6">
        <VellumLogo className="vl-splash-logo h-[clamp(72px,14vh,120px)] w-auto" />
        <p aria-label="VELLUM" className="mt-7 whitespace-nowrap text-[clamp(22px,4vw,34px)] font-medium uppercase tracking-[0.5em] text-sand">
          {NAME.split('').map((ch, i) => (
            <span key={i} aria-hidden="true" className="vl-splash-letter" style={{ animationDelay: `${250 + i * 70}ms` }}>{ch}</span>
          ))}
        </p>
        <span aria-hidden="true" className="vl-splash-line mt-5 h-px w-40 origin-left bg-wine" />
        <p className="mt-4 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.34em] text-sand/55">FiveM 3D &amp; Asset Suite</p>
      </div>
    </div>
  )
}
