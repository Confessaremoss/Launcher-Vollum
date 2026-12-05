// Pack de pelúcias (PRO), no formato do pelucia_valorant: um resource só de modelos, com
//   <pack>/fxmanifest.lua   (um DLC_ITYP_REQUEST por pelúcia)
//   <pack>/stream/<nome>.ydr + .ytd + .ycd (opcional) + .ytyp (gerado pelo VELLUM)
// O nome do arquivo é o nome do archetype, do dicionário de textura e do clip: o script que spawna a pelúcia
// usa esse nome. Por isso nada é renomeado sozinho; nome inválido ou repetido bloqueia.

export type PlushItem = { name: string; ydr?: Uint8Array; ytd?: Uint8Array; ycd?: Uint8Array }
export type PlushFile = { path: string; data: Uint8Array | string }

export const PLUSH_NAME = /^[a-z][a-z0-9_]{1,62}$/
const isRsc7 = (b?: Uint8Array) => !!b && b.length >= 16 && b[0] === 0x52 && b[1] === 0x53 && b[2] === 0x43 && b[3] === 0x37

/** Junta arquivos soltos (ou de um pack aberto) por nome: x.ydr + x.ytd + x.ycd = pelúcia "x". */
export function groupPlushFiles(files: ReadonlyArray<{ name: string; data: Uint8Array }>, into: PlushItem[] = []): { items: PlushItem[]; warnings: string[] } {
  const warnings: string[] = []
  const items = into.map((i) => ({ ...i }))
  const by = new Map(items.map((i) => [i.name, i]))
  for (const f of files) {
    const base = f.name.split(/[\\/]/).pop()!
    const m = /^(.+)\.(ydr|ytd|ycd|ytyp)$/i.exec(base)
    if (!m) { if (!/fxmanifest\.lua$|\.txt$|\/$/i.test(f.name)) warnings.push(`${base}: ignorado (use .ydr, .ytd e .ycd)`); continue }
    const name = m[1]!.toLowerCase()
    const ext = m[2]!.toLowerCase() as 'ydr' | 'ytd' | 'ycd' | 'ytyp'
    if (ext === 'ytyp') { warnings.push(`${base}: o VELLUM gera o .ytyp de novo a partir do .ydr`); continue }
    const item = by.get(name) ?? { name }
    if (!by.has(name)) { by.set(name, item); items.push(item) }
    if (item[ext]) warnings.push(`${base}: substituiu o ${ext} que já estava em "${name}"`)
    item[ext] = f.data
  }
  return { items, warnings }
}

export function plushProblems(packName: string, items: readonly PlushItem[]): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  if (!/^[a-z0-9][a-z0-9_-]{1,40}$/.test(packName)) errors.push('Nome do pack: letras minúsculas, números, _ e - (2 a 41).')
  if (!items.length) errors.push('Adicione pelo menos uma pelúcia (.ydr + .ytd).')
  for (const i of items) {
    if (!PLUSH_NAME.test(i.name)) errors.push(`"${i.name}": nome inválido (minúsculas, números e _, começando por letra, até 63). Renomeie o arquivo antes de adicionar.`)
    if (!i.ydr) errors.push(`${i.name}: falta o .ydr (modelo)`)
    else if (!isRsc7(i.ydr)) errors.push(`${i.name}.ydr: não é RSC7 (criptografado pelo Escrow ou não é modelo do GTA)`)
    if (!i.ytd) warnings.push(`${i.name}: sem .ytd, só funciona com textura embutida no .ydr`)
    else if (!isRsc7(i.ytd)) errors.push(`${i.name}.ytd: não é RSC7`)
    if (i.ycd && !isRsc7(i.ycd)) errors.push(`${i.name}.ycd: não é RSC7`)
    if (/^(prop|v|p|hei|xm|ba|ch|sf)_/.test(i.name)) warnings.push(`${i.name}: prefixo usado pelo jogo base; um nome próprio evita trocar um prop nativo sem querer`)
  }
  return { errors, warnings }
}

export function plushManifest(packName: string, names: readonly string[]): string {
  return [
    `-- Pack de pelúcias gerado pelo VELLUM (${names.length}).`,
    "fx_version 'cerulean'",
    "game 'gta5'",
    "lua54 'yes'",
    '',
    `description 'Modelos de pelúcia: ${names.join(', ').replace(/'/g, '')}'`,
    '',
    ...[...names].sort().map((n) => `data_file 'DLC_ITYP_REQUEST' 'stream/${n}.ytyp'`),
    '',
  ].join('\n')
}

/** Monta os arquivos do zip. `ytyps` vem do sidecar (um por pelúcia); faltando um, lança. */
export function buildPlushPack(packName: string, items: readonly PlushItem[], ytyps: ReadonlyMap<string, Uint8Array>): PlushFile[] {
  const { errors } = plushProblems(packName, items)
  if (errors.length) throw new Error(errors[0])
  const out: PlushFile[] = [{ path: `${packName}/fxmanifest.lua`, data: plushManifest(packName, items.map((i) => i.name)) }]
  for (const i of [...items].sort((a, b) => a.name.localeCompare(b.name))) {
    const ytyp = ytyps.get(i.name)
    if (!isRsc7(ytyp)) throw new Error(`${i.name}: .ytyp não foi gerado`)
    out.push({ path: `${packName}/stream/${i.name}.ydr`, data: i.ydr! })
    if (i.ytd) out.push({ path: `${packName}/stream/${i.name}.ytd`, data: i.ytd })
    if (i.ycd) out.push({ path: `${packName}/stream/${i.name}.ycd`, data: i.ycd })
    out.push({ path: `${packName}/stream/${i.name}.ytyp`, data: ytyp! })
  }
  out.push({
    path: `${packName}/LEIA-ME.txt`,
    data: [
      `${packName}: pelúcias geradas pelo VELLUM`,
      '',
      `Instalação: resources/${packName} e "ensure ${packName}" no server.cfg.`,
      'Este resource só registra os modelos. O script que dá/spawna a pelúcia usa estes nomes de modelo:',
      ...items.map((i) => `  ${i.name}${i.ycd ? ` (animação: clip dictionary "${i.name}")` : ''}`),
      '',
      'Confira no jogo: o modelo aparece, a textura carrega, a animação toca (se tiver .ycd) e a distância de LOD.',
    ].join('\n'),
  })
  return out
}
