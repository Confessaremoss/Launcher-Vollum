import { useEffect, useState } from 'react'
import { StudioBackdrop, VellumLogo } from './ui'
import { tr } from './i18n'

const NAME = 'VELLUM'

/** Abertura curta: logo sobe, o nome entra letra por letra, um filete branco cresce e tudo some em ~1,8 s. */
export function Splash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const a = setTimeout(() => setLeaving(true), reduce ? 300 : 1450)
    const b = setTimeout(onDone, reduce ? 500 : 1800)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [onDone])
  return (
    <div className={`vl-splash fixed inset-0 z-[100] grid place-items-center overflow-hidden bg-ink ${leaving ? 'vl-splash-out' : ''}`}>
      <StudioBackdrop />
      <div className="vl-splash-sub relative flex flex-col items-center px-6">
        <VellumLogo className="vl-splash-logo h-[clamp(64px,12vh,104px)] w-auto" />
        <p aria-label={tr('VELLUM')} className="mt-7 whitespace-nowrap text-[clamp(22px,4vw,32px)] font-medium uppercase tracking-[0.5em] text-sand">
          {NAME.split('').map((ch, i) => (
            <span key={i} aria-hidden="true" className="vl-splash-letter" style={{ animationDelay: `${220 + i * 60}ms` }}>{ch}</span>
          ))}
        </p>
        <span aria-hidden="true" className="vl-splash-line mt-5 h-px w-40 origin-left bg-sand/60" />
        <p className="mt-4 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.34em] text-mute">{tr('FiveM 3D & Asset Suite')}</p>
      </div>
    </div>
  )
}
