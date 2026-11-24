export type PlanId = 'free' | 'pro' | 'studio' | 'enterprise'

export const PLAN_RANK: Record<PlanId, number> = { free: 0, pro: 1, studio: 2, enterprise: 3 }

/** Linha de `public.my_entitlements` (view com security_invoker). */
export type EntitlementRow = {
  product_id: string
  product_kind: 'plan' | 'addon'
  starts_at: string
  expires_at: string | null
  revoked_at: string | null
}

function isPlanId(id: string): id is PlanId {
  return Object.hasOwn(PLAN_RANK, id)
}

/** Ativo = começou, não venceu (expires_at <= now já é vencido) e não foi revogado. Data inválida nunca concede. */
function isActive(row: EntitlementRow, now: Date): boolean {
  if (row.revoked_at !== null) return false
  const start = Date.parse(row.starts_at)
  if (Number.isNaN(start) || start > now.getTime()) return false
  if (row.expires_at === null) return true
  const end = Date.parse(row.expires_at)
  return !Number.isNaN(end) && end > now.getTime()
}

export function resolvePlan(rows: EntitlementRow[], now: Date): PlanId {
  let best: PlanId = 'free'
  for (const row of rows) {
    if (row.product_kind !== 'plan' || !isPlanId(row.product_id) || !isActive(row, now)) continue
    if (PLAN_RANK[row.product_id] > PLAN_RANK[best]) best = row.product_id
  }
  return best
}

export function activeAddons(rows: EntitlementRow[], now: Date): string[] {
  const ids = rows.filter((r) => r.product_kind === 'addon' && isActive(r, now)).map((r) => r.product_id)
  return [...new Set(ids)]
}
