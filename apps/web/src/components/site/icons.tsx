// Ícones em SVG (traço) para não depender de biblioteca externa.
type P = { className?: string; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' | 'false' }
function S({ d, className, strokeWidth = 2, ...rest }: P & { d: string[] }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} {...rest}>
      {d.map((x) => <path key={x} d={x} />)}
    </svg>
  )
}
export const ArrowRight = (p: P) => <S {...p} d={['M5 12h14', 'm12 5 7 7-7 7']} />
export const ChevronLeft = (p: P) => <S {...p} d={['m15 18-6-6 6-6']} />
export const ChevronRight = (p: P) => <S {...p} d={['m9 18 6-6-6-6']} />
export const CircleCheck = (p: P) => <S {...p} d={['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'm9 12 2 2 4-4']} />
export const Crown = (p: P) => <S {...p} d={['M2 7l4.5 5L12 4l5.5 8L22 7l-2 12H4z']} />
export const ShieldCheck = (p: P) => <S {...p} d={['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'm9 12 2 2 4-4']} />
