// Regras de plano/tokens no lado da interface. Só para exibir e evitar trabalho inútil:
// quem decide custo, saldo, débito e marca d'água é a API (servidor) + o núcleo Rust (save_export).
export type Plan = 'free' | 'pro' | 'studio' | 'enterprise'
export type ExportAction = 'cloth' | 'texture' | 'handling' | 'tattoo' | 'vehicle' | 'vehicle_pro' | 'weapon' | 'project' | 'raw'
export type Cost = number | 'pro'
export type Tokens = { plan: Plan; unlimited: boolean; balance: number | null; allowance: number | null; watermark: boolean; needsKey?: boolean; costs?: Partial<Record<string, Cost>> }

/** Espelho da tabela do servidor (usado só até a API responder com `costs`). */
export const DEFAULT_COSTS: Record<ExportAction, Cost> = {
  texture: 10, handling: 10, tattoo: 10, cloth: 15, weapon: 20, vehicle: 25, vehicle_pro: 'pro', project: 0, raw: 0,
}

export function costOf(t: Tokens | null, action: ExportAction): Cost {
  const c = t?.costs?.[action]
  return c === 'pro' || (typeof c === 'number' && Number.isFinite(c) && c >= 0) ? c : DEFAULT_COSTS[action]
}

export type Gate = { ok: true } | { ok: false; code: 'recurso_pro' | 'sem_tokens' | 'key_free_necessaria'; have: number; need: number }

/** Pode exportar? Plano pago sempre; FREE conforme custo e saldo. Sem dados ainda: deixa o servidor decidir. */
export function gate(t: Tokens | null, action: ExportAction): Gate {
  if (!t || t.unlimited) return { ok: true }
  const c = costOf(t, action)
  const have = Math.max(0, t.balance ?? 0)
  if (c === 'pro') return { ok: false, code: 'recurso_pro', have, need: 0 }
  if (t.needsKey && c > 0) return { ok: false, code: 'key_free_necessaria', have: 0, need: c }
  return c > have ? { ok: false, code: 'sem_tokens', have, need: c } : { ok: true }
}

/** Texto do custo dentro do botão. */
export function costLabel(t: Tokens | null, action: ExportAction): string {
  const c = costOf(t, action)
  if (t?.unlimited) return c === 0 ? '' : '∞ PRO'
  if (c === 0) return ''
  if (c === 'pro') return 'PRO'
  const g = gate(t, action)
  if (!g.ok && g.code === 'key_free_necessaria') return `${c} tokens · ative a key grátis`
  return g.ok ? `${c} tokens` : `Tokens insuficientes (${g.have}/${g.need})`
}
