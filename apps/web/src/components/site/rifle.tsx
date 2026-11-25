export function RifleShape({ x = 0, y = 0, scale = 1 }: { x?: number; y?: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} strokeLinejoin="round">
      {/* stock */}
      <path d="M0 34 L74 20 L122 20 L122 52 L86 52 L28 78 L4 80 Z" fill="#160a0d" stroke="#ECD3B5" strokeOpacity="0.55" strokeWidth="1.4" />
      <path d="M14 66 L70 44" stroke="#ECD3B5" strokeOpacity="0.2" />
      {/* receiver */}
      <rect x="120" y="14" width="156" height="40" rx="4" fill="#1d0b10" stroke="#ECD3B5" strokeOpacity="0.7" strokeWidth="1.4" />
      <rect x="182" y="22" width="44" height="10" rx="2" fill="#800020" className="vl-glow" />
      <path d="M132 44 H262" stroke="#ECD3B5" strokeOpacity="0.18" />
      {/* grip */}
      <path d="M170 54 L198 54 L188 104 L164 104 Z" fill="#160a0d" stroke="#ECD3B5" strokeOpacity="0.55" strokeWidth="1.4" />
      {/* trigger guard */}
      <path d="M198 54 Q214 74 236 56" fill="none" stroke="#ECD3B5" strokeOpacity="0.45" strokeWidth="1.4" />
      {/* magazine (animated part) */}
      <g className="vl-float-slow">
        <path d="M222 54 L254 54 L268 112 Q252 120 236 116 Z" fill="#2a0d15" stroke="#800020" strokeWidth="1.6" />
        <path d="M232 70 L256 70 M236 84 L260 84 M240 98 L262 98" stroke="#ECD3B5" strokeOpacity="0.2" />
      </g>
      {/* handguard */}
      <rect x="274" y="20" width="128" height="28" rx="3" fill="#120709" stroke="#ECD3B5" strokeOpacity="0.55" strokeWidth="1.4" />
      {[290, 308, 326, 344, 362, 380].map((vx) => (
        <rect key={vx} x={vx} y="28" width="10" height="12" rx="1.5" fill="none" stroke="#ECD3B5" strokeOpacity="0.28" />
      ))}
      {/* barrel + muzzle */}
      <rect x="402" y="30" width="96" height="8" rx="1" fill="#1d0b10" stroke="#ECD3B5" strokeOpacity="0.6" />
      <rect x="496" y="25" width="26" height="18" rx="2" fill="#1d0b10" stroke="#ECD3B5" strokeOpacity="0.7" />
      <path d="M502 25 V43 M510 25 V43" stroke="#ECD3B5" strokeOpacity="0.3" />
      {/* scope */}
      <rect x="146" y="-14" width="108" height="20" rx="10" fill="#160a0d" stroke="#ECD3B5" strokeOpacity="0.7" strokeWidth="1.4" />
      <circle cx="252" cy="-4" r="9" fill="#000" stroke="#800020" strokeWidth="1.6" />
      <rect x="168" y="6" width="10" height="8" fill="#ECD3B5" fillOpacity="0.35" />
      <rect x="222" y="6" width="10" height="8" fill="#ECD3B5" fillOpacity="0.35" />
      {/* front sight */}
      <path d="M392 20 L392 8 L400 8 L402 20" fill="#160a0d" stroke="#ECD3B5" strokeOpacity="0.5" />
    </g>
  )
}

export function PlayingCard({ x, y, r = 0, label = 'A', delay = '0s' }: { x: number; y: number; r?: number; label?: string; delay?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="vl-float" style={{ ['--r' as string]: `${r}deg`, animationDelay: delay }}>
        <rect width="38" height="54" rx="4" fill="#0b0506" stroke="#ECD3B5" strokeOpacity="0.75" />
        <text x="6" y="14" fontSize="10" fontWeight="700" fill="#ECD3B5" fontFamily="ui-monospace, monospace">
          {label}
        </text>
        <path d="M19 20 L27 29 L19 38 L11 29 Z" fill="#800020" />
      </g>
    </g>
  )
}

export function Star({ x, y, s = 1, delay = '0s' }: { x: number; y: number; s?: number; delay?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path
        className="vl-float"
        style={{ animationDelay: delay }}
        d="M0 -10 L2.6 -2.6 L10 0 L2.6 2.6 L0 10 L-2.6 2.6 L-10 0 L-2.6 -2.6 Z"
        fill="#ECD3B5"
      />
    </g>
  )
}
