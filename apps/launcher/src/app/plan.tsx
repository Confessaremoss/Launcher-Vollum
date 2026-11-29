// Plano e tokens na interface: badge, custo nos botões de exportar e aviso de upgrade.
// Só exibe: quem decide custo, saldo e marca d'água é a API + o núcleo Rust (save_export).
import { useEffect, useState } from 'react'
import { onShield, onTokens, refreshTokens, setShield, shieldEnabled, tokensNow, type ExportAction, type Tokens } from '../api'
import { costLabel, gate } from '../lib/licensing/tokens'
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

/** Mantém o saldo igual ao do servidor: a cada 60 s e quando a janela volta ao foco. Montar uma vez (AppShell). */
export function useTokenSync() {
  useEffect(() => {
    void refreshTokens()
    const id = window.setInterval(() => void refreshTokens(), 60_000)
    const onFocus = () => void refreshTokens()
    window.addEventListener('focus', onFocus)
    return () => { window.clearInterval(id); window.removeEventListener('focus', onFocus) }
  }, [])
}

/** Custo dentro do botão: "· 15 tokens", "· Tokens insuficientes (12/15)", "· PRO" (FREE) ou "· ∞ PRO" (pago). */
export function CostTag({ action }: { action: ExportAction }) {
  const t = useTokens()
  const label = costLabel(t, action)
  if (!label) return null
  const blocked = !gate(t, action).ok
  return <span className={`ml-1 shrink-0 font-mono text-[10px] tabular-nums ${blocked ? 'text-sand underline decoration-wine decoration-2 underline-offset-2' : 'opacity-75'}`}>· {label}</span>
}

/** true quando o FREE não pode pagar a ação (o botão fica apagado, mas o clique abre o upgrade). */
export function useBlocked(action: ExportAction): boolean {
  return !gate(useTokens(), action).ok
}

export const isPro = (t: Tokens | null) => !!t?.unlimited

/** Moedinha VELLUM (bordô com borda bege). */
export function Coin() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" aria-hidden="true">
      <circle cx="8" cy="8" r="7" fill="#800020" stroke="#ECD3B5" strokeWidth="1" />
      <circle cx="8" cy="8" r="4.6" fill="none" stroke="#ECD3B5" strokeOpacity="0.35" strokeWidth="0.8" />
      <path d="M5.6 5.2 8 11l2.4-5.8" fill="none" stroke="#ECD3B5" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  )
}

/** Saldo compacto para o topo das ferramentas: moedinha + tokens (FREE) ou ∞ (PRO). Clique no FREE abre o upgrade. */
export function TokenCoin() {
  const t = useTokens()
  if (!t) return null
  const free = !t.unlimited
  const balance = Math.max(0, t.balance ?? 0)
  const allowance = t.allowance ?? 100
  if (free && t.needsKey) {
    return (
      <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('vellum:upgrade', { detail: 'key_free_necessaria' }))} title="Sem key grátis ativada neste PC: 0 tokens"
        className="flex h-7 shrink-0 items-center gap-1.5 rounded-[2px] border border-wine px-2 font-mono text-[11px] tabular-nums text-sand hover:bg-wine/[0.18]">
        <Coin /><span>0</span><span className="text-[10px] uppercase tracking-[0.08em] text-sand/55">ativar key grátis</span>
      </button>
    )
  }
  return (
    <button type="button" onClick={() => { if (free) window.dispatchEvent(new CustomEvent('vellum:upgrade', { detail: 'sem_tokens' })) }}
      title={free ? `Plano FREE: ${balance} de ${allowance} tokens (renova a cada 30 dias)` : `Plano ${t.plan.toUpperCase()}: tokens ilimitados`}
      className={`flex h-7 shrink-0 items-center gap-1.5 rounded-[2px] border px-2 font-mono text-[11px] tabular-nums ${free ? 'border-sand/20 text-sand hover:border-sand/[0.38]' : 'cursor-default border-wine bg-wine/[0.18] text-sand'}`}>
      <Coin />
      {free ? <span>{balance}<span className="text-sand/35"> / {allowance}</span></span> : <span>∞</span>}
      <span className="text-[10px] uppercase tracking-[0.08em] text-sand/55">tokens</span>
    </button>
  )
}

/** Saldo na barra de status (sempre visível, inclusive com a barra lateral recolhida). */
export function TokenStatus() {
  const t = useTokens()
  if (!t) return <span className="ml-auto" />
  return (
    <span className={`ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono tabular-nums ${t.unlimited ? 'text-sand' : 'text-sand/75'}`}>
      <Coin />
      {t.unlimited ? `PLANO ${t.plan.toUpperCase()} · ∞ TOKENS` : t.needsKey ? 'PLANO FREE · SEM KEY · 0 TOKENS' : `PLANO FREE · ${Math.max(0, t.balance ?? 0)} / ${t.allowance ?? 100} TOKENS`}
    </span>
  )
}

/** Indicador permanente do plano: FREE com saldo e barra; PRO com ∞ e estado do PRO Shield. */
export function PlanBadge({ onClick }: { onClick: () => void }) {
  const t = useTokens()
  const [shield, setShieldOn] = useState(shieldEnabled)
  useEffect(() => onShield(setShieldOn), [])
  if (!t) return null
  if (t.unlimited) {
    return (
      <button type="button" onClick={onClick} title="Plano pago: exportações ilimitadas e sem marca d’água"
        className="flex w-full flex-col gap-1 rounded-[2px] border border-wine bg-wine/[0.18] px-2 py-1.5 text-left">
        <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tabular-nums tracking-[0.08em] text-sand"><Coin />Plano {t.plan.toUpperCase()} · ∞ tokens</span>
        <span className={`self-start rounded-[2px] border px-1 font-mono text-[9px] uppercase tracking-[0.08em] ${shield ? 'border-wine bg-wine text-sand' : 'border-sand/20 text-sand/55'}`}>{shield ? 'PRO Shield ativo' : 'PRO Shield desligado'}</span>
      </button>
    )
  }
  const allowance = t.allowance ?? 100
  const balance = Math.max(0, t.balance ?? 0)
  if (t.needsKey) {
    return (
      <div className="flex w-full flex-col gap-1.5 rounded-[2px] border border-wine px-2 py-1.5">
        <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tabular-nums tracking-[0.08em] text-sand"><Coin />FREE · sem key · 0 tokens</span>
        <span className="text-[10px] leading-snug text-sand/55">Pegue a key grátis com /key no Discord e ative em Licenças.</span>
        <button type="button" onClick={onClick} className="h-6 rounded-[2px] border border-wine bg-wine text-[11px] font-medium text-sand hover:bg-wine-hover">Ativar key</button>
      </div>
    )
  }
  return (
    <div className="flex w-full flex-col gap-1.5 rounded-[2px] border border-sand/20 px-2 py-1.5">
      <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tabular-nums tracking-[0.08em] text-sand/75"><Coin />Plano FREE · {balance} / {allowance} tokens</span>
      <span className="h-[3px] w-full bg-sand/10" role="progressbar" aria-valuemin={0} aria-valuemax={allowance} aria-valuenow={balance} aria-label="Tokens restantes">
        <span className="block h-full bg-wine" style={{ width: `${Math.min(100, (balance / Math.max(1, allowance)) * 100)}%` }} />
      </span>
      <button type="button" onClick={onClick} className="h-6 rounded-[2px] border border-wine bg-wine text-[11px] font-medium text-sand hover:bg-wine-hover">Upgrade PRO</button>
    </div>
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
        <p className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55"><span aria-hidden="true" className="h-px w-6 bg-wine" />{code === 'sem_tokens' ? 'Tokens esgotados' : code === 'key_free_necessaria' ? 'Key grátis' : 'Recurso PRO'}</p>
        <p className="text-sm text-sand">{MESSAGES[code] ?? MESSAGES.recurso_pro}</p>
        {code === 'key_free_necessaria' ? <p className="leading-relaxed">No Discord do VELLUM use <span className="font-mono text-sand">/key</span>, depois em Licenças: Resgatar key → Ativar neste PC. A key fica presa a este PC para sempre; é uma por PC e por conta.</p> : null}
        {t && !t.unlimited && !t.needsKey ? <p className="font-mono tabular-nums text-sand/55">Saldo: {t.balance ?? 0} / {t.allowance ?? 100} tokens · renova a cada 30 dias</p> : null}
        <ul className="flex flex-col gap-1 border-y border-sand/10 py-2 text-[11px]">
          <li>KEY PRO: tokens ilimitados em todas as ferramentas</li>
          <li>FREE: textura/handling 10 · roupa 15 · arma 20 · veículo 25 tokens</li>
          <li>Blindagem 32–128 tiros + Full Blindado, edição do _hi.yft e live-sync PSD</li>
          <li>Proteção Anti-Dump (PRO Shield)</li>
          <li>Exportações 100% limpas, sem marca d’água</li>
        </ul>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn('ghost')} onClick={() => setCode(null)}>Agora não</button>
          <button type="button" className={btn('primary')} onClick={() => { setCode(null); onLicenses() }}>{code === 'key_free_necessaria' ? 'Ir para Licenças' : 'Ativar KEY PRO'}</button>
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
      title={pro ? 'Exporta só o que o FiveM usa, fxmanifest pronto para o Cfx Escrow, sem caminhos locais e com SHA256SUMS.txt. NÃO criptografa nada: sem subir no Cfx Escrow (Keymaster), quem tem o arquivo ou faz dump da cidade pega o modelo. Nem o Escrow é inquebrável.' : 'Exclusivo do plano PRO'}
      className={`flex h-7 w-full items-center gap-2 rounded-[2px] border px-2.5 text-xs ${active ? 'border-wine bg-wine/[0.18] text-sand' : 'border-sand/20 bg-ink-900 text-sand/75 hover:border-sand/[0.38] hover:text-sand'}`}>
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" aria-hidden="true"><path d={pro ? 'M8 1.5 13.5 3.5v4c0 3.2-2.3 5.8-5.5 7-3.2-1.2-5.5-3.8-5.5-7v-4z' : 'M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v7h-9z'} fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
      <span className="min-w-0 flex-1 truncate text-left">{compact ? 'PRO Shield' : 'PRO Shield (pacote limpo + Escrow)'}</span>
      {pro ? <span className={`h-3.5 w-6 shrink-0 rounded-[2px] border ${active ? 'border-wine bg-wine' : 'border-sand/20'} relative`}><span className={`absolute top-[1px] size-2.5 rounded-[1px] bg-sand ${active ? 'right-[1px]' : 'left-[1px]'}`} /></span>
        : <span className="shrink-0 rounded-[2px] border border-wine px-1 font-mono text-[10px] text-sand">PRO</span>}
    </button>
  )
}
