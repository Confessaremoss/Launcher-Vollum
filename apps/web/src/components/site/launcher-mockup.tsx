import { PlayingCard, RifleShape, Star } from './rifle'

const tabs = ['Dashboard', 'Gun Animator', 'Texture & Shader', 'Meta & Inventory', 'Cloud Vault']
const tracks = [
  { label: 'ferrolho', keys: [40, 120, 170] },
  { label: 'carregador', keys: [70, 200] },
  { label: 'efeito: cartas', keys: [20, 95, 150, 230] },
  { label: 'traçante', keys: [130, 260] },
]

export function LauncherMockup() {
  return (
    <svg
      viewBox="0 0 960 580"
      role="img"
      aria-labelledby="launcher-title"
      className="h-auto w-full"
    >
      <title id="launcher-title">
        Janela do VELLUM Launcher com a aba Gun Animator aberta: um fuzil no centro com cartas e estrelas flutuando e a linha do tempo de animação embaixo.
      </title>
      <defs>
        <radialGradient id="lm-glow" cx="50%" cy="48%" r="50%">
          <stop offset="0" stopColor="#800020" stopOpacity="0.55" />
          <stop offset="1" stopColor="#800020" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="lm-trail" x1="0" x2="1">
          <stop offset="0" stopColor="#800020" stopOpacity="0" />
          <stop offset="0.7" stopColor="#800020" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ECD3B5" />
        </linearGradient>
        <pattern id="lm-grid" width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M28 0 H0 V28" fill="none" stroke="#ECD3B5" strokeOpacity="0.05" />
        </pattern>
        <clipPath id="lm-view">
          <rect x="200" y="44" width="744" height="372" rx="8" />
        </clipPath>
      </defs>

      {/* window */}
      <rect x="0.5" y="0.5" width="959" height="579" rx="14" fill="#050203" stroke="#ECD3B5" strokeOpacity="0.16" />
      <path d="M0 34 H960" stroke="#ECD3B5" strokeOpacity="0.1" />
      <circle cx="20" cy="17" r="4" fill="#ECD3B5" fillOpacity="0.2" />
      <circle cx="34" cy="17" r="4" fill="#ECD3B5" fillOpacity="0.2" />
      <circle cx="48" cy="17" r="4" fill="#800020" />
      <text x="480" y="21" textAnchor="middle" fontSize="10.5" fill="#ECD3B5" fillOpacity="0.5" fontFamily="ui-monospace, monospace" letterSpacing="2">
        VELLUM — m4_carbon.vlm
      </text>

      {/* sidebar */}
      <g>
        <rect x="16" y="50" width="22" height="22" rx="4" fill="#800020" />
        <text x="27" y="66" textAnchor="middle" fontSize="13" fontWeight="900" fill="#ECD3B5">V</text>
        <text x="46" y="65" fontSize="11" fontWeight="800" letterSpacing="3" fill="#ECD3B5">VELLUM</text>
        {tabs.map((t, i) => {
          const y = 98 + i * 38
          const active = i === 1
          return (
            <g key={t}>
              {active && <rect x="10" y={y - 16} width="176" height="30" rx="6" fill="#800020" fillOpacity="0.22" stroke="#800020" strokeOpacity="0.7" />}
              {active && <rect x="10" y={y - 10} width="2.5" height="18" rx="1" fill="#ECD3B5" />}
              <text x="26" y={y + 3} fontSize="12" fill={active ? '#ECD3B5' : '#E9E9E9'} fillOpacity={active ? 1 : 0.5} fontWeight={active ? 600 : 400}>
                {t}
              </text>
            </g>
          )
        })}
        <rect x="16" y="350" width="168" height="56" rx="8" fill="none" stroke="#ECD3B5" strokeOpacity="0.12" />
        <text x="28" y="372" fontSize="9" fill="#ECD3B5" fillOpacity="0.5" fontFamily="ui-monospace, monospace" letterSpacing="1.5">LICENÇA</text>
        <text x="28" y="391" fontSize="12" fill="#ECD3B5" fontWeight="700">PRO · este PC</text>
      </g>

      {/* viewport */}
      <rect x="200" y="44" width="744" height="372" rx="8" fill="#000" stroke="#ECD3B5" strokeOpacity="0.1" />
      <g clipPath="url(#lm-view)">
        <rect x="200" y="44" width="744" height="372" fill="url(#lm-grid)" />
        <ellipse cx="575" cy="230" rx="330" ry="170" fill="url(#lm-glow)" className="vl-glow" />
        <ellipse cx="575" cy="350" rx="240" ry="16" fill="#800020" fillOpacity="0.18" />

        {/* light trail / tracers */}
        <path d="M812 236 C 860 230, 900 210, 944 196" stroke="url(#lm-trail)" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M812 240 C 870 244, 910 252, 944 262" stroke="#800020" strokeOpacity="0.6" strokeWidth="1.5" strokeDasharray="10 8" fill="none" />

        <RifleShape x={296} y={210} />

        {/* floating effects */}
        <PlayingCard x={360} y={92} r={-14} label="A" />
        <PlayingCard x={470} y={74} r={8} label="K" delay="1.2s" />
        <PlayingCard x={700} y={96} r={16} label="Q" delay="2.1s" />
        <PlayingCard x={800} y={300} r={-8} label="J" delay="0.6s" />
        <Star x={300} y={140} s={0.9} delay="0.4s" />
        <Star x={640} y={70} s={0.6} delay="1.6s" />
        <Star x={860} y={150} s={1.1} delay="2.4s" />
        <Star x={270} y={330} s={0.5} delay="1s" />

        {/* gizmo */}
        <g transform="translate(560 247)">
          <path d="M0 0 H44" stroke="#800020" strokeWidth="2" />
          <path d="M0 0 V-44" stroke="#ECD3B5" strokeWidth="2" />
          <circle r="3.5" fill="#ECD3B5" />
        </g>
        {/* viewport hud */}
        <text x="216" y="66" fontSize="9.5" fill="#ECD3B5" fillOpacity="0.5" fontFamily="ui-monospace, monospace" letterSpacing="1.5">
          PERSPECTIVA · 60 FPS
        </text>
        <g transform="translate(790 56)">
          <rect width="140" height="24" rx="12" fill="#800020" fillOpacity="0.25" stroke="#800020" />
          <text x="70" y="16" textAnchor="middle" fontSize="10" fill="#ECD3B5" fontFamily="ui-monospace, monospace" letterSpacing="1">
            peça: carregador
          </text>
        </g>
      </g>

      {/* timeline */}
      <rect x="200" y="428" width="744" height="138" rx="8" fill="#030102" stroke="#ECD3B5" strokeOpacity="0.1" />
      <text x="216" y="450" fontSize="9.5" fill="#ECD3B5" fillOpacity="0.55" fontFamily="ui-monospace, monospace" letterSpacing="1.5">
        LINHA DO TEMPO · recarga.anim
      </text>
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
        <g key={i}>
          <path d={`M${340 + i * 58} 458 V466`} stroke="#ECD3B5" strokeOpacity="0.25" />
          <text x={340 + i * 58} y="476" textAnchor="middle" fontSize="8" fill="#E9E9E9" fillOpacity="0.3" fontFamily="ui-monospace, monospace">
            {i * 6}
          </text>
        </g>
      ))}
      {tracks.map((t, i) => {
        const y = 494 + i * 18
        return (
          <g key={t.label}>
            <text x="216" y={y + 4} fontSize="10" fill="#E9E9E9" fillOpacity="0.55">{t.label}</text>
            <rect x="340" y={y - 4} width="580" height="8" rx="4" fill="#ECD3B5" fillOpacity="0.04" />
            {t.keys.map((k, j) => (
              <path key={j} d={`M${340 + k * 2} ${y - 5} l5 5 l-5 5 l-5 -5 Z`} fill={i % 2 ? '#ECD3B5' : '#800020'} />
            ))}
          </g>
        )
      })}
      <g className="vl-scan">
        <path d="M420 456 V560" stroke="#ECD3B5" strokeWidth="1.5" />
        <path d="M414 456 h12 l-6 7 Z" fill="#ECD3B5" />
      </g>
    </svg>
  )
}
