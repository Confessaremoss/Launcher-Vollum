// Plano e tokens na interface: badge, custo nos botões de exportar e aviso de upgrade.
// Só exibe: quem decide custo, saldo e marca d'água é a API + o núcleo Rust (save_export).
import { useEffect, useState } from 'react'
import { onShield, onTokens, refreshTokens, setShield, shieldEnabled, tokensNow, type ExportAction, type Tokens } from '../api'
import { balanceLabel, costLabel, gate, isPaid } from '../lib/licensing/tokens'
import { MESSAGES } from '../messages'
import { btn } from './buttons'
import { tr } from '../i18n'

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

/** Custo dentro do botão: "· 15 TOKENS", "· TOKENS INSUFICIENTES (12/15)", "· PRO" (FREE) ou "· ∞ PRO" (pago). */
export function CostTag({ action }: { action: ExportAction }) {
  const t = useTokens()
  const label = costLabel(t, action)
  if (!label) return null
  const blocked = !gate(t, action).ok
  return <span className={`ml-1 shrink-0 font-mono text-[10px] tabular-nums ${blocked ? 'text-sand underline decoration-sand/40 decoration-2 underline-offset-2' : 'opacity-75'}`}>· {label}</span>
}

/** true quando o FREE não pode pagar a ação (o botão fica apagado, mas o clique abre o upgrade). */
export function useBlocked(action: ExportAction): boolean {
  return !gate(useTokens(), action).ok
}

/** Plano pago. FREE com tokens ∞ não é PRO (marca d'água, sem PRO Shield/blindagem/_hi). */
export const isPro = isPaid

/** Moedinha VELLUM (bordô com borda bege). */
export function Coin() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" aria-hidden="true">
      <circle cx="8" cy="8" r="7" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="1" />
      <circle cx="8" cy="8" r="4.6" fill="none" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="0.8" />
      <path d="M5.6 5.2 8 11l2.4-5.8" fill="none" stroke="#FFFFFF" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Badge único de saldo: moedinha V + "<saldo> TOKENS" ("∞ TOKENS" no pago ou no FREE ilimitado).
 * Sem key ou sem saldo: clique abre o aviso de key/upgrade; senão leva a Licenças quando `onClick` vem.
 */
export function TokenCoin({ onClick, wide = false }: { onClick?: () => void; wide?: boolean }) {
  const t = useTokens()
  if (!t) return null
  const free = !isPaid(t)
  const empty = free && !t.unlimited && (t.needsKey || (t.balance ?? 0) <= 0)
  const click = () => {
    if (empty) window.dispatchEvent(new CustomEvent('vellum:upgrade', { detail: t.needsKey ? 'key_free_necessaria' : 'sem_tokens' }))
    else onClick?.()
  }
  const title = t.needsKey ? tr('Sem key grátis ativada neste PC: 0 tokens')
    : t.unlimited ? (free ? 'Plano FREE com tokens ilimitados' : `Plano ${t.plan.toUpperCase()}: tokens ilimitados`)
    : `Plano FREE: ${Math.max(0, t.balance ?? 0)} tokens (renova para ${t.allowance ?? 100} a cada 30 dias)`
  return (
    <button type="button" onClick={click} title={title}
      className={`flex h-7 shrink-0 items-center gap-1.5 vl-cut-sm border px-2 font-mono text-[11px] uppercase tabular-nums tracking-[0.06em] text-sand ${wide ? 'w-full' : ''} ${empty ? 'border-wine hover:bg-wine/[0.18]' : 'border-sand/20 hover:border-sand/[0.38]'}`}>
      <Coin /><span>{balanceLabel(t)}</span>
    </button>
  )
}

/** Saldo na barra de status (visível mesmo com a barra lateral recolhida). */
export function TokenStatus() {
  const t = useTokens()
  if (!t) return <span className="ml-auto" />
  return <span className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono uppercase tabular-nums text-sand/75"><Coin />{balanceLabel(t)}</span>
}

/** Badge da barra lateral: o mesmo pill compacto (sem card de plano nem estado do Shield). */
export function PlanBadge({ onClick }: { onClick: () => void }) {
  return <TokenCoin onClick={onClick} wide />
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
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70" role="dialog" aria-modal="true" aria-label={tr('Plano PRO')}>
      <div className="flex w-[min(420px,92vw)] flex-col gap-3 vl-cut-sm border border-sand/20 bg-ink-900 p-5 text-xs text-sand/75">
        <p className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55"><span aria-hidden="true" className="h-px w-6 bg-wine" />{code === 'sem_tokens' ? tr('Tokens insuficientes') : code === 'key_free_necessaria' ? tr('Key grátis') : 'Recurso PRO'}</p>
        <p className="text-sm text-sand">{MESSAGES[code] ?? MESSAGES.recurso_pro}</p>
        {code === 'key_free_necessaria' ? <p className="leading-relaxed">{tr('No Discord do VELLUM use')}{' '}<span className="font-mono text-sand">/key</span>{tr(', depois em Licenças: Resgatar key → Ativar neste PC. A key fica presa a este PC para sempre; é uma por PC e por conta.')}</p> : null}
        {t && !t.unlimited && !t.needsKey ? <p className="font-mono uppercase tabular-nums text-sand/55">{tr('Saldo:')}{' '}{Math.max(0, t.balance ?? 0)} {' '}{tr('tokens · renova para')}{' '}{t.allowance ?? 100} {' '}{tr('a cada 30 dias')}</p> : null}
        <ul className="flex flex-col gap-1 border-y border-sand/10 py-2 text-[11px]">
          <li>{tr('KEY PRO: todas as ferramentas (armas, Vehicle Editor, Texture Studio, tatuagens, Vault) e tokens ilimitados')}</li>
          <li>{tr('FREE: só VELLUM Explorer, Cloth Studio e Handling · textura/handling 10 · roupa 15 tokens')}</li>
          <li>{tr('Blindagem 32–128 tiros + Full Blindado, edição do _hi.yft e live-sync PSD')}</li>
          <li>{tr('PRO Shield: pacote limpo + manifesto pronto para o Cfx Escrow')}</li>
          <li>{tr('Exportações 100% limpas, sem marca d’água')}</li>
        </ul>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn('ghost')} onClick={() => setCode(null)}>{tr('Agora não')}</button>
          <button type="button" className={btn('primary')} onClick={() => { setCode(null); onLicenses() }}>{code === 'key_free_necessaria' ? tr('Ir para Licenças') : tr('Ativar KEY PRO')}</button>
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
  const pro = isPaid(t)
  const active = pro && on
  const click = () => {
    if (!pro) { window.dispatchEvent(new CustomEvent('vellum:upgrade', { detail: 'recurso_pro' })); return }
    setShield(!on)
  }
  return (
    <button type="button" role="switch" aria-checked={active} onClick={click}
      title={pro ? tr('Exporta só o que o FiveM usa, fxmanifest pronto para o Cfx Escrow, sem caminhos locais e com SHA256SUMS.txt. NÃO criptografa nada: sem subir no Cfx Escrow (Keymaster), quem tem o arquivo ou faz dump da cidade pega o modelo. Nem o Escrow é inquebrável.') : tr('Exclusivo do plano PRO')}
      className={`flex h-7 w-full items-center gap-2 vl-cut-sm border px-2.5 text-xs ${active ? 'border-wine bg-wine/[0.18] text-sand' : 'border-sand/20 bg-ink-900 text-sand/75 hover:border-sand/[0.38] hover:text-sand'}`}>
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" aria-hidden="true"><path d={pro ? 'M8 1.5 13.5 3.5v4c0 3.2-2.3 5.8-5.5 7-3.2-1.2-5.5-3.8-5.5-7v-4z' : 'M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v7h-9z'} fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
      <span className="min-w-0 flex-1 truncate text-left">{compact ? tr('PRO Shield') : tr('PRO Shield (pacote limpo + Escrow)')}</span>
      {pro ? <span className={`h-3.5 w-6 shrink-0 vl-cut-sm border ${active ? 'border-wine bg-wine' : 'border-sand/20'} relative`}><span className={`absolute top-[1px] size-2.5 rounded-[1px] bg-sand ${active ? 'right-[1px]' : 'left-[1px]'}`} /></span>
        : <span className="shrink-0 vl-cut-sm border border-wine px-1 font-mono text-[10px] text-sand">{tr('PRO')}</span>}
    </button>
  )
}
