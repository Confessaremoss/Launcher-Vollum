/** Concessão de plano/add-on por admin (Fase 1, sem Stripe). Lógica isolada das portas de I/O para ser testável. */

export type NewEntitlement = {
  user_id: string
  product_id: string
  source: 'admin'
  starts_at: string
  expires_at: string | null
}

export type GrantPorts = {
  findUserIdByEmail(email: string): Promise<string | null>
  productExists(productId: string): Promise<boolean>
  insertEntitlement(row: NewEntitlement): Promise<{ id: string }>
}

export type GrantArgs = { email: string; productId: string; days?: number }

const DAY_MS = 86_400_000

export async function grantPlan(ports: GrantPorts, args: GrantArgs, now = new Date()): Promise<{ entitlementId: string }> {
  const { days } = args
  if (days !== undefined && (!Number.isInteger(days) || days < 0 || days > 3650)) {
    throw new Error('dias_invalidos')
  }
  const email = args.email.trim().toLowerCase()
  const userId = await ports.findUserIdByEmail(email)
  if (!userId) throw new Error('usuario_nao_encontrado')
  if (!(await ports.productExists(args.productId))) throw new Error('produto_invalido')

  const startsAt = now.toISOString()
  const expiresAt = days === undefined ? null : new Date(now.getTime() + days * DAY_MS).toISOString()
  const { id } = await ports.insertEntitlement({
    user_id: userId,
    product_id: args.productId,
    source: 'admin',
    starts_at: startsAt,
    expires_at: expiresAt,
  })
  return { entitlementId: id }
}
