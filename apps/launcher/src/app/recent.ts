// Projetos recentes do hub inicial. Guarda o próprio projeto (JSON) no armazenamento
// local para poder reabrir sem procurar o arquivo. Projetos grandes demais ficam só
// com o nome (aí o hub pede para abrir o arquivo).
import type { AppRoute } from './moduleRegistry'

export type RecentProject = {
  id: string
  name: string
  tool: 'animator' | 'clothing'
  route: AppRoute
  savedAt: string
  /** JSON do projeto, ou null quando passou do limite. */
  body: string | null
}

const KEY = 'vellum.recent'
const MAX_ITEMS = 8
const MAX_BODY = 1_500_000

function read(): RecentProject[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(list) ? (list as RecentProject[]) : []
  } catch {
    return []
  }
}

export function listRecent(): RecentProject[] {
  return read()
}

export function pushRecent(item: Omit<RecentProject, 'id' | 'savedAt' | 'body'> & { body: string }): void {
  const body = item.body.length <= MAX_BODY ? item.body : null
  const next: RecentProject = { ...item, id: `${item.tool}:${item.name}`, savedAt: new Date().toISOString(), body }
  const list = [next, ...read().filter((r) => r.id !== next.id)].slice(0, MAX_ITEMS)
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // Armazenamento cheio: tenta de novo sem os corpos.
    try {
      localStorage.setItem(KEY, JSON.stringify(list.map((r) => ({ ...r, body: null }))))
    } catch { /* sem armazenamento: a lista só não persiste */ }
  }
}

export function removeRecent(id: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(read().filter((r) => r.id !== id)))
  } catch { /* ignora */ }
}
