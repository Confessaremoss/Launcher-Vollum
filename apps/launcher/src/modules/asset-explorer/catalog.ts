// Catálogo de roupas: arquivos indexados do GTA V do usuário (cache local) + pastas de dump.
// O índice fica em arquivos.json no diretório de dados do app; abrir de novo é instantâneo.
import { api } from '../../api'
import { buildCatalog, type CatalogItem } from './catalogBuild'

export type { CatalogItem } from './catalogBuild'

let cache: CatalogItem[] | null = null

export async function loadCatalog(force = false): Promise<CatalogItem[]> {
  if (cache && !force) return cache
  cache = buildCatalog(await api.explorer.catalogFiles().catch(() => []))
  return cache
}

export function invalidateCatalog() {
  cache = null
}
