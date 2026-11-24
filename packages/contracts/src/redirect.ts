const BASE = 'http://vellum.invalid'

/**
 * Só aceita caminhos internos ("/algo"). O caminho é resolvido como o navegador faria
 * (inclusive "..", "." e codificações) e precisa continuar no mesmo host, sem começar por "//".
 * Devolve o caminho normalizado + query + âncora.
 */
export function safeRedirect(next: string | null | undefined, fallback = '/painel'): string {
  if (typeof next !== 'string' || !next.startsWith('/')) return fallback
  let decoded: string
  try {
    decoded = decodeURIComponent(next)
  } catch {
    return fallback
  }
  for (const candidate of [next, decoded]) {
    if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\')) return fallback
    if (/[\u0000-\u001f\u007f\\]/.test(candidate)) return fallback
  }
  let url: URL
  try {
    url = new URL(next, BASE)
  } catch {
    return fallback
  }
  if (url.origin !== BASE || url.pathname.startsWith('//')) return fallback
  // Segmentos codificados (%2e%2e) que o URL não resolve: resolve de novo a versão decodificada.
  const again = new URL(decodeURIComponent(url.pathname), BASE)
  if (again.origin !== BASE || again.pathname.startsWith('//')) return fallback
  return url.pathname + url.search + url.hash
}
