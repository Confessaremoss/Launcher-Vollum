import { RifleShape } from './rifle'

export function AnimatorMockup() {
  return (
    <svg viewBox="0 0 420 240" role="img" aria-label="Editor de curvas do Gun Animator com o ferrolho em movimento" className="h-auto w-full">
      <rect width="420" height="240" rx="10" fill="#030102" />
      <RifleShape x={58} y={44} scale={0.56} />
      <path d="M20 150 H400" stroke="#ECD3B5" strokeOpacity="0.1" />
      {[0, 1, 2, 3].map((i) => (
        <path key={i} d={`M20 ${170 + i * 16} H400`} stroke="#ECD3B5" strokeOpacity="0.04" />
      ))}
      <path d="M20 210 C 80 210, 90 166, 150 166 S 220 214, 270 200 S 350 166, 400 172" stroke="#800020" strokeWidth="2.4" fill="none" />
      <path d="M20 190 C 100 190, 140 182, 200 190 S 320 206, 400 196" stroke="#ECD3B5" strokeOpacity="0.45" strokeWidth="1.4" fill="none" strokeDasharray="4 5" />
      {([[150, 166], [270, 200], [400, 172]] as const).map(([x, y]) => (
        <rect key={x} x={x - 4} y={y - 4} width="8" height="8" transform={`rotate(45 ${x} ${y})`} fill="#ECD3B5" />
      ))}
      <path d="M232 150 V230" stroke="#ECD3B5" strokeOpacity="0.8" />
    </svg>
  )
}

export function TextureMockup() {
  const swatches = ['#800020', '#3a0f18', '#ECD3B5', '#1a1a1a']
  return (
    <svg viewBox="0 0 420 240" role="img" aria-label="Texture Lab com esfera de material e controles de rugosidade e metal" className="h-auto w-full">
      <defs>
        <radialGradient id="tx-sphere" cx="35%" cy="32%" r="70%">
          <stop offset="0" stopColor="#ECD3B5" stopOpacity="0.9" />
          <stop offset="0.25" stopColor="#800020" />
          <stop offset="1" stopColor="#0a0204" />
        </radialGradient>
      </defs>
      <rect width="420" height="240" rx="10" fill="#030102" />
      <circle cx="120" cy="120" r="74" fill="url(#tx-sphere)" />
      <ellipse cx="120" cy="206" rx="60" ry="6" fill="#800020" fillOpacity="0.25" />
      {['rugosidade', 'metal', 'desgaste'].map((l, i) => {
        const y = 62 + i * 46
        const w = [118, 72, 140][i] ?? 0
        return (
          <g key={l}>
            <text x="236" y={y} fontSize="10" fill="#E9E9E9" fillOpacity="0.55" fontFamily="ui-monospace, monospace">{l}</text>
            <rect x="236" y={y + 10} width="160" height="4" rx="2" fill="#ECD3B5" fillOpacity="0.1" />
            <rect x="236" y={y + 10} width={w} height="4" rx="2" fill="#800020" />
            <circle cx={236 + w} cy={y + 12} r="6" fill="#ECD3B5" />
          </g>
        )
      })}
      {swatches.map((c, i) => (
        <rect key={c} x={236 + i * 42} y="190" width="32" height="24" rx="4" fill={c} stroke="#ECD3B5" strokeOpacity={i === 0 ? 0.9 : 0.15} />
      ))}
    </svg>
  )
}

export function MetaMockup() {
  return (
    <div className="overflow-hidden rounded-[10px] bg-[#030102] font-mono text-[11.5px] leading-6" aria-label="Trecho de código do arquivo weapons.meta">
      <div className="flex items-center justify-between border-b border-sand/10 px-4 py-2 text-[10px] uppercase tracking-[0.2em] text-sand/50">
        <span>weapons.meta</span>
        <span className="text-wine">gerado</span>
      </div>
      <pre className="overflow-x-auto px-4 py-3 text-ink/70">
        <code>
          <span className="text-sand/50">{'<Item type="CWeaponInfo">'}</span>
          {'\n  '}
          <span className="text-sand">{'<Name>'}</span>WEAPON_M4CARBON<span className="text-sand">{'</Name>'}</span>
          {'\n  '}
          <span className="text-sand">{'<Damage value="'}</span>
          <span className="rounded-sm bg-wine/40 px-1 text-sand">32.000000</span>
          <span className="text-sand">{'" />'}</span>
          {'\n  '}
          <span className="text-sand">{'<HeadShotDamageModifierPlayer value="'}</span>1.6<span className="text-sand">{'" />'}</span>
          {'\n  '}
          <span className="text-sand">{'<ClipSize>'}</span>30<span className="text-sand">{'</ClipSize>'}</span>
          {'\n  '}
          <span className="text-sand">{'<RecoilShakeAmplitude value="'}</span>0.42<span className="text-sand">{'" />'}</span>
          {'\n'}
          <span className="text-sand/50">{'</Item>'}</span>
        </code>
      </pre>
    </div>
  )
}

export function VaultMockup() {
  const rows = [
    { n: 'm4_carbon.vlm', s: '38 MB', v: 'v12' },
    { n: 'glock_ouro.vlm', s: '21 MB', v: 'v4' },
    { n: 'efeitos/cartas.fx', s: '2 MB', v: 'v7' },
  ]
  return (
    <div className="flex flex-col gap-2 rounded-[10px] bg-[#030102] p-4" aria-label="Lista de arquivos salvos no Cloud Vault">
      {rows.map((r, i) => (
        <div key={r.n} className="flex items-center justify-between rounded-md border border-sand/10 px-3 py-2.5">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className={`size-2 rounded-full ${i === 0 ? 'bg-wine' : 'bg-sand/30'}`} />
            <span className="font-mono text-xs text-ink/80">{r.n}</span>
          </div>
          <span className="font-mono text-[10px] text-ink/40">
            {r.s} · {r.v}
          </span>
        </div>
      ))}
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-sand/10">
        <div className="h-full w-2/3 bg-wine" />
      </div>
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink/40">sincronizando · 2 de 3</p>
    </div>
  )
}
