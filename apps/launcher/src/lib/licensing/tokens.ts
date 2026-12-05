// Regras de plano/tokens no lado da interface. Só para exibir e evitar trabalho inútil:
// quem decide custo, saldo, débito e marca d'água é a API (servidor) + o núcleo Rust (save_export).
export type Plan = 'free' | 'pro' | 'studio' | 'enterprise'
export type ExportAction = 'cloth' | 'texture' | 'handling' | 'tattoo' | 'vehicle' | 'vehicle_pro' | 'weapon' | 'weapon_pack' | 'plush_pack' | 'project' | 'raw'
export type Cost = number | 'pro'
export type Tokens = { plan: Plan; unlimited: boolean; balance: number | null; allowance: number | null; watermark: boolean; needsKey?: boolean; costs?: Partial<Record<string, Cost>> }

/** Espelho da tabela do servidor (usado só até a API responder com `costs`). */
export const DEFAULT_COSTS: Record<ExportAction, Cost> = {
  texture: 10, handling: 10, cloth: 15, tattoo: 'pro', weapon: 'pro', weapon_pack: 'pro', plush_pack: 'pro', vehicle: 'pro', vehicle_pro: 'pro', project: 0, raw: 0,
}

/** Ações que são PRO mesmo se a API (versão antiga) não mandar o custo delas. */
const PRO_ONLY: ReadonlySet<ExportAction> = new Set(['weapon_pack', 'plush_pack'])

export function costOf(t: Tokens | null, action: ExportAction): Cost {
  if (PRO_ONLY.has(action)) return 'pro'
  const c = t?.costs?.[action]
  return c === 'pro' || (typeof c === 'number' && Number.isFinite(c) && c >= 0) ? c : DEFAULT_COSTS[action]
}

export type Gate = { ok: true } | { ok: false; code: 'recurso_pro' | 'sem_tokens' | 'key_free_necessaria'; have: number; need: number }

/** Plano pago (PRO/STUDIO/ENTERPRISE). FREE com tokens ∞ continua FREE: marca d'água e sem recurso PRO. */
export const isPaid = (t: Tokens | null) => !!t && t.plan !== 'free'

/** Pode exportar? Plano pago sempre; FREE conforme custo e saldo (ou ∞). Sem dados ainda: deixa o servidor decidir. */
export function gate(t: Tokens | null, action: ExportAction): Gate {
  if (!t || isPaid(t)) return { ok: true }
  const c = costOf(t, action)
  const have = Math.max(0, t.balance ?? 0)
  if (c === 'pro') return { ok: false, code: 'recurso_pro', have, need: 0 }
  if (t.unlimited) return { ok: true }
  if (t.needsKey && c > 0) return { ok: false, code: 'key_free_necessaria', have: 0, need: c }
  return c > have ? { ok: false, code: 'sem_tokens', have, need: c } : { ok: true }
}

/** Texto do custo dentro do botão: "25 TOKENS", "∞ PRO", "∞ TOKENS" (FREE ilimitado), "PRO", "TOKENS INSUFICIENTES (12/15)". */
export function costLabel(t: Tokens | null, action: ExportAction): string {
  const c = costOf(t, action)
  if (c === 0) return ''
  if (isPaid(t)) return '∞ PRO'
  if (c === 'pro') return 'PRO'
  if (t?.unlimited) return '∞ TOKENS'
  const g = gate(t, action)
  if (!g.ok && g.code === 'key_free_necessaria') return `${c} TOKENS · ATIVE A KEY GRÁTIS`
  return g.ok ? `${c} TOKENS` : `TOKENS INSUFICIENTES (${g.have}/${g.need})`
}

/** Texto do saldo no badge: "∞ TOKENS" ou "85 TOKENS". */
export function balanceLabel(t: Tokens): string {
  return t.unlimited ? '∞ TOKENS' : `${t.needsKey ? 0 : Math.max(0, t.balance ?? 0)} TOKENS`
}
