// Plano e tokens na interface: badge, custo nos botões de exportar e aviso de upgrade.
// Só exibe: quem decide custo, saldo e marca d'água é a API + o núcleo Rust (save_export).
import { useEffect, useState } from 'react'
import { onShield, onTokens, refreshTokens, setShield, shieldEnabled, TOKEN_COST, tokensNow, type ExportAction, type Tokens } from '../api'
import { MESSAGES } from '../messages'
import { btn } from './buttons'

export function useTokens(): Tokens | null {
  const [t, setT] = useState(tokensNow)
  useEffect(() => {
    const off = onTokens(setT)
    if (!tokensNow()) void refreshTokens()
    return off
  }, [])
  return t
}

/** "· 15 tokens" / "· PRO" no plano FREE; nada nos planos pagos. */
export function CostTag({ action }: { action: ExportAction }) {
  const t = useTokens()
  const c = TOKEN_COST[action]
  if (t?.unlimited || c === 0) return null
  return <span className="ml-1 shrink-0 font-mono text-[10px] tabular-nums opacity-75">· {c === 'pro' ? 'PRO' : `${c} tokens`}</span>
}

export const isPro = (t: Tokens | null) => !!t?.unlimited

/** Badge do plano: "FREE · 85 / 100 tokens" ou "PRO · ILIMITADO". */
export function PlanBadge({ onClick, compact = false }: { onClick: () => void; compact?: boolean }) {
  const t = useTokens()
  if (!t) return null
  const pro = t.unlimited
  const label = pro ? `${t.plan.toUpperCase()} · ILIMITADO` : `FREE · ${t.balance ?? 0} / ${t.allowance ?? 100} tokens`
  return (
    <button type="button" onClick={onClick} title={pro ? 'Plano pago: exportações ilimitadas e sem marca d’água' : 'Plano FREE: exportações gastam tokens e saem com marca d’água'}
      className={`flex h-7 items-center gap-1.5 rounded-[2px] border px-2 font-mono text-[10px] uppercase tabular-nums tracking-[0.08em] ${pro ? 'border-wine bg-wine text-sand' : 'border-sand/20 text-sand/75 hover:border-sand/[0.38] hover:text-sand'}`}>
      {compact ? (pro ? 'PRO' : `${t.balance ?? 0}`) : label}
    </button>
  )
}

/** Abre quando a API recusa a exportação por falta de tokens ou por ser recurso PRO. */
export function UpgradeModal({ onLicenses }: { onLicenses: () => void }) {
  const [code, setCode] = useState<string | null>(null)
  const t = useTokens()
  useEffect(() => {
    const on = (e: Event) => setCode(String((e as CustomEvent).detail ?? 'recurso_pro'))
    window.addEventListener('vellum:upgrade', on)
    return () => window.removeEventListener('vellum:upgrade', on)
  }, [])
  if (!code) return null
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70" role="dialog" aria-modal="true" aria-label="Plano PRO">
      <div className="flex w-[min(420px,92vw)] flex-col gap-3 rounded-[2px] border border-sand/20 bg-ink-900 p-5 text-xs text-sand/75">
        <p className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55"><span aria-hidden="true" className="h-px w-6 bg-wine" />{code === 'sem_tokens' ? 'Tokens esgotados' : 'Recurso PRO'}</p>
        <p className="text-sm text-sand">{MESSAGES[code] ?? MESSAGES.recurso_pro}</p>
        {t && !t.unlimited ? <p className="font-mono tabular-nums text-sand/55">Saldo: {t.balance ?? 0} / {t.allowance ?? 100} tokens · renova a cada 30 dias</p> : null}
        <ul className="flex flex-col gap-1 border-y border-sand/10 py-2 text-[11px]">
          <li>KEY PRO: tokens ilimitados em todas as ferramentas</li>
          <li>Blindagem até 128 tiros + Full Blindado, remoção em .yft e _hi.yft</li>
          <li>Arma animada (.ydr + .ycd) e exportações sem marca d’água</li>
        </ul>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn('ghost')} onClick={() => setCode(null)}>Agora não</button>
          <button type="button" className={btn('primary')} onClick={() => { setCode(null); onLicenses() }}>Ativar KEY PRO</button>
        </div>
      </div>
    </div>
  )
}

/**
 * Proteção Anti-Dump (PRO Shield): só com KEY PRO. No FREE mostra cadeado + PRO e abre o upgrade.
 * Ligado, o export vai só com o que o FiveM usa, fxmanifest endurecido para o Cfx Escrow,
 * sem comentários de caminho local e com SHA256SUMS.txt. Os recursos RSC7 não são alterados.
 */
export function ShieldToggle({ compact = false }: { compact?: boolean }) {
  const t = useTokens()
  const [on, setOn] = useState(shieldEnabled)
  useEffect(() => onShield(setOn), [])
  const pro = !!t?.unlimited
  const active = pro && on
  const click = () => {
    if (!pro) { window.dispatchEvent(new CustomEvent('vellum:upgrade', { detail: 'recurso_pro' })); return }
    setShield(!on)
  }
  return (
    <button type="button" role="switch" aria-checked={active} onClick={click}
      title={pro ? 'Exporta só o que o FiveM usa, fxmanifest pronto para o Cfx Escrow, sem caminhos locais e com SHA256SUMS.txt. Nenhum export local é 100% à prova de dump de memória.' : 'Exclusivo do plano PRO'}
      className={`flex h-7 w-full items-center gap-2 rounded-[2px] border px-2.5 text-xs ${active ? 'border-wine bg-wine/[0.18] text-sand' : 'border-sand/20 bg-ink-900 text-sand/75 hover:border-sand/[0.38] hover:text-sand'}`}>
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" aria-hidden="true"><path d={pro ? 'M8 1.5 13.5 3.5v4c0 3.2-2.3 5.8-5.5 7-3.2-1.2-5.5-3.8-5.5-7v-4z' : 'M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v7h-9z'} fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
      <span className="min-w-0 flex-1 truncate text-left">{compact ? 'PRO Shield' : 'Proteção Anti-Dump (PRO Shield)'}</span>
      {pro ? <span className={`h-3.5 w-6 shrink-0 rounded-[2px] border ${active ? 'border-wine bg-wine' : 'border-sand/20'} relative`}><span className={`absolute top-[1px] size-2.5 rounded-[1px] bg-sand ${active ? 'right-[1px]' : 'left-[1px]'}`} /></span>
        : <span className="shrink-0 rounded-[2px] border border-wine px-1 font-mono text-[10px] text-sand">PRO</span>}
    </button>
  )
}
