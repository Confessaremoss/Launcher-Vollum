/**
 * Endereço para onde o site manda o navegador depois de aprovar o Launcher: o servidorzinho local que o próprio
 * Launcher abriu em 127.0.0.1. Qualquer outra coisa é recusada (nada de redirecionar para fora).
 */
export function loopbackCallback(url: string | undefined): string | null {
  if (!url) return null
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  const port = Number(u.port)
  if (u.protocol !== 'http:' || u.hostname !== '127.0.0.1' || u.username || u.password) return null
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return null
  if (u.pathname !== '/callback' || [...u.searchParams.keys()].join() !== 'token') return null
  if (!/^vlc_[A-Za-z0-9_-]{20,100}$/.test(u.searchParams.get('token') ?? '')) return null
  return u.toString()
}
