/**
 * Só aceita caminhos internos ("/algo"). Qualquer coisa que um navegador possa
 * interpretar como outro host (//, /\, esquema, controle, codificação disso) cai no fallback.
 */
export function safeRedirect(next: string | null | undefined, fallback = '/painel'): string {
  if (typeof next !== 'string') return fallback
  let decoded: string
  try {
    decoded = decodeURIComponent(next)
  } catch {
    return fallback
  }
  for (const candidate of [next, decoded]) {
    if (!candidate.startsWith('/')) return fallback
    const second = candidate.charAt(1)
    if (second === '/' || second === '\\') return fallback
    if (/[\u0000-\u001f\u007f\\]/.test(candidate)) return fallback
  }
  return next
}
