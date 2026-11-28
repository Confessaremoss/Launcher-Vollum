// Montagem pura do catálogo (sem IPC), testada em test/catalog.test.ts.
import { parseClothName, type Gender, type Slot } from '../clothing/names.ts'

export type RawFile = { gender: string; pack: string; name: string; path: string; source: 'gta' | 'dump' }

export type CatalogItem = {
  gender: Gender
  slot: Slot
  drawable: number
  pack: string
  source: 'gta' | 'dump'
  ydd: { name: string; path: string }
  ytds: Array<{ name: string; path: string }>
}

/** Junta .ydd com as .ytd do mesmo slot/drawable dentro do mesmo pack. Pura (testada). */
export function buildCatalog(files: readonly RawFile[]): CatalogItem[] {
  const groups = new Map<string, { ydd?: RawFile; ytds: RawFile[]; gender: Gender; slot: Slot; drawable: number; pack: string; source: 'gta' | 'dump' }>()
  for (const f of files) {
    const p = parseClothName(f.name)
    if (!p) continue
    const gender = (f.gender === 'mp_m_freemode_01' || f.gender === 'mp_f_freemode_01' ? f.gender : p.gender) as Gender | null
    if (!gender) continue
    const key = `${f.source}|${f.pack}|${gender}|${p.slot}|${p.drawable}`
    const g = groups.get(key) ?? { ytds: [], gender, slot: p.slot, drawable: p.drawable, pack: f.pack, source: f.source }
    if (p.kind === 'ydd') g.ydd = f
    else g.ytds.push(f)
    groups.set(key, g)
  }
  const out: CatalogItem[] = []
  for (const g of groups.values()) {
    if (!g.ydd) continue
    out.push({
      gender: g.gender, slot: g.slot, drawable: g.drawable, pack: g.pack, source: g.source,
      ydd: { name: g.ydd.name, path: g.ydd.path },
      ytds: g.ytds.sort((a, b) => a.name.localeCompare(b.name)).map((t) => ({ name: t.name, path: t.path })),
    })
  }
  // Base do jogo primeiro, depois DLCs e dumps; dentro do pack, pela numeração.
  const rank = (i: CatalogItem) => (i.source === 'dump' ? 2 : i.pack === i.gender || i.pack === `${i.gender}_p` ? 0 : 1)
  return out.sort((a, b) => rank(a) - rank(b) || a.pack.localeCompare(b.pack) || a.drawable - b.drawable)
}

