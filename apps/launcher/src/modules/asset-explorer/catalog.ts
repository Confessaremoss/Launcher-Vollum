// Catálogo de roupas: a busca e a paginação acontecem no Rust (índice em cache no disco).
// Aqui só tipos e um atalho para pedir uma página.
import { api, type CatalogEntry, type CatalogPage } from '../../api'
import type { Gender, Slot } from '../clothing/names'

export type CatalogItem = CatalogEntry & { gender: Gender; slot: Slot }

export const PAGE_SIZE = 100

export async function queryCatalog(gender: Gender, slot: Slot | null, q: string, offset = 0, limit = PAGE_SIZE): Promise<CatalogPage & { items: CatalogItem[] }> {
  return (await api.explorer.queryCatalog(gender, slot, q, offset, limit)) as CatalogPage & { items: CatalogItem[] }
}
