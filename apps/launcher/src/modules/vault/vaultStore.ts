// Cloud Vault — camada local (IndexedDB). Funciona offline e sem conta; a sincronização
// com a nuvem usa esta mesma lista como cache quando estiver ligada.
export type VaultCategory = 'armas' | 'roupas' | 'texturas' | 'projetos'
export type VaultItem = {
  id: string
  /** Nome do arquivo original (com extensão). */
  name: string
  /** Nome que o usuário deu ao importar. */
  title?: string
  description?: string
  /** Miniatura PNG da prévia 3D. */
  thumb?: Uint8Array
  category: VaultCategory
  size: number
  createdAt: string
  type: string
}
type Stored = VaultItem & { data: Uint8Array }

const DB = 'vellum-vault'
const STORE = 'items'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' }) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export function guessCategory(name: string): VaultCategory {
  const n = name.toLowerCase()
  if (n.endsWith('.vellum') || n.includes('_projeto')) return 'projetos'
  if (n.endsWith('.ytd') || n.endsWith('.png') || n.endsWith('.dds')) return 'texturas'
  if (n.endsWith('.ydd') || /(jbib|lowr|feet|accs|task|freemode)/.test(n)) return 'roupas'
  return 'armas'
}

export const vault = {
  async list(): Promise<VaultItem[]> {
    const all = await tx<Stored[]>('readonly', (s) => s.getAll() as IDBRequest<Stored[]>)
    return all.map(({ data: _data, ...meta }) => meta).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  },
  async add(name: string, data: Uint8Array, category = guessCategory(name), extra: { title?: string; description?: string; thumb?: Uint8Array } = {}): Promise<VaultItem> {
    const item: Stored = { id: crypto.randomUUID(), name, category, size: data.byteLength, createdAt: new Date().toISOString(), type: name.split('.').pop()?.toLowerCase() ?? '', data, ...extra }
    await tx('readwrite', (s) => s.put(item))
    const { data: _data, ...meta } = item
    return meta
  },
  async get(id: string): Promise<Uint8Array | null> {
    const item = await tx<Stored | undefined>('readonly', (s) => s.get(id) as IDBRequest<Stored | undefined>)
    return item?.data ?? null
  },
  async remove(id: string): Promise<void> {
    await tx('readwrite', (s) => s.delete(id))
  },
}
