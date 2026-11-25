/**
 * Decisão de acesso, pura e testável. Falha fechada: na dúvida sobre MFA, exige o desafio.
 * Quem chama: getViewer/requireViewer (dal.ts).
 */
export type Aal = 'aal1' | 'aal2'

export type Viewer = { id: string; email: string; aal: Aal; mfaEnrolled: boolean }

export type AccessInput = {
  claims: { sub: string; email?: string; aal?: string } | null
  /** nextLevel de mfa.getAuthenticatorAssuranceLevel(); null = não foi possível consultar. */
  nextLevel: Aal | null
}

export type AccessDecision = { kind: 'anon' } | { kind: 'needs_mfa' } | { kind: 'ok'; viewer: Viewer }

export function decideAccess({ claims, nextLevel }: AccessInput): AccessDecision {
  if (!claims || !claims.sub) return { kind: 'anon' }
  const aal: Aal = claims.aal === 'aal2' ? 'aal2' : 'aal1'
  if (nextLevel === null) return aal === 'aal2' ? ok(claims, aal, true) : { kind: 'needs_mfa' }
  if (nextLevel === 'aal2' && aal !== 'aal2') return { kind: 'needs_mfa' }
  return ok(claims, aal, nextLevel === 'aal2')
}

function ok(claims: { sub: string; email?: string }, aal: Aal, mfaEnrolled: boolean): AccessDecision {
  return { kind: 'ok', viewer: { id: claims.sub, email: claims.email ?? '', aal, mfaEnrolled } }
}
