import { unzipAny } from '../../animator/export/zip'

/** Arquivos escolhidos (zips, uma pasta ou arquivos soltos) → grupos de caminho → bytes. */
export async function readInputs(list: FileList | null): Promise<Array<{ label: string; entries: Map<string, Uint8Array> }>> {
  const out: Array<{ label: string; entries: Map<string, Uint8Array> }> = []
  const loose = new Map<string, Uint8Array>()
  const folders = new Map<string, Map<string, Uint8Array>>()
  for (const f of Array.from(list ?? [])) {
    const data = new Uint8Array(await f.arrayBuffer())
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || ''
    if (/\.zip$/i.test(f.name)) { out.push({ label: f.name, entries: await unzipAny(data) }); continue }
    if (rel.includes('/')) {
      const top = rel.split('/')[0]!
      const m = folders.get(top) ?? new Map<string, Uint8Array>()
      folders.set(top, m)
      m.set(rel, data)
      continue
    }
    loose.set(f.name, data)
  }
  for (const [label, entries] of folders) out.push({ label, entries })
  if (loose.size) out.push({ label: 'arquivos', entries: loose })
  return out
}
