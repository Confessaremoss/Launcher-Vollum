// Manequim próprio do usuário (.obj/.glb do PC dele), guardado só neste PC (IndexedDB).
// O VELLUM não distribui malha do GTA: quem quiser um corpo editado carrega o arquivo aqui.
import type { Gender } from './names'

export type CustomMannequin = { gender: Gender; name: string; kind: 'obj' | 'glb'; data: ArrayBuffer }

const DB = 'vellum-mannequin'
const STORE = 'bodies'

function open(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => ok(req.result)
    req.onerror = () => fail(req.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((ok, fail) => {
    const r = run(db.transaction(STORE, mode).objectStore(STORE))
    r.onsuccess = () => ok(r.result)
    r.onerror = () => fail(r.error)
  })
}

export async function getMannequin(gender: Gender): Promise<CustomMannequin | null> {
  try { return (await tx<CustomMannequin | undefined>('readonly', (s) => s.get(gender) as IDBRequest<CustomMannequin | undefined>)) ?? null } catch { return null }
}

export async function saveMannequin(gender: Gender, file: File): Promise<CustomMannequin> {
  const ext = file.name.toLowerCase().split('.').pop()
  if (ext !== 'obj' && ext !== 'glb') throw new Error('Use um arquivo .obj ou .glb.')
  if (file.size > 64 * 1024 * 1024) throw new Error('Arquivo grande demais (máx. 64 MB).')
  const item: CustomMannequin = { gender, name: file.name, kind: ext, data: await file.arrayBuffer() }
  await tx('readwrite', (s) => s.put(item, gender))
  return item
}

export async function clearMannequin(gender: Gender): Promise<void> {
  await tx('readwrite', (s) => s.delete(gender))
}
