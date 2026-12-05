// Conferência de spawn do pacote de carro (puro, sem Tauri: testável). Fail-closed: se o jogo não teria como
// montar o carro (modelo sem .yft, txd sem .ytd, handlingId sem handling, XML quebrado, número inválido), o
// export para aqui com o motivo, em vez de gerar um resource em que o comando de spawn não puxa nada.
import type { Vehicle } from './store'

/** Nomes de modelo (modelName) declarados nos vehicles.meta. */
export function modelNames(xml: string): string[] {
  return [...xml.matchAll(/<modelName>\s*([^<\s]+)\s*<\/modelName>/gi)].map((m) => m[1]!.toLowerCase())
}

/** O carro só spawna pelo nome se um vehicles.meta registrado declarar o modelName do .yft. */
export function spawnProblem(v: Pick<Vehicle, 'name'>, metas: ReadonlyArray<{ kind: string | null; text: string }>): string | null {
  const declared = metas.filter((m) => m.kind === 'VEHICLE_METADATA_FILE').flatMap((m) => modelNames(m.text))
  if (!metas.some((m) => m.kind === 'VEHICLE_METADATA_FILE')) return null // substituição de carro do jogo: o nome já existe
  if (!declared.includes(v.name.toLowerCase())) return `O vehicles.meta não declara o modelo "${v.name}" (declara: ${declared.join(', ') || 'nenhum'}). O carro não spawna com esse nome; o <modelName> tem que ser igual ao nome do .yft.`
  return null
}

/** Cada carro declarado no vehicles.meta: modelo, dicionário de textura e handling. */
export type VehicleEntry = { model: string; txd: string; handling: string }
export function vehicleEntries(xml: string): VehicleEntry[] {
  const out: VehicleEntry[] = []
  const starts = [...xml.matchAll(/<modelName>/gi)].map((m) => m.index!)
  starts.forEach((at, i) => {
    const chunk = xml.slice(at, starts[i + 1] ?? xml.length)
    const tag = (t: string) => new RegExp(`<${t}>\\s*([^<]*?)\\s*</${t}>`, 'i').exec(chunk)?.[1]?.toLowerCase() ?? ''
    out.push({ model: tag('modelName'), txd: tag('txdName'), handling: tag('handlingId') })
  })
  return out
}

/** handlingName de cada CHandlingData do handling.meta. */
export const handlingNames = (xml: string): string[] => [...xml.matchAll(/<handlingName>\s*([^<\s]+)\s*<\/handlingName>/gi)].map((m) => m[1]!.toLowerCase())

/** "1,5" (meta salvo em Windows pt-BR) → "1.5" nos atributos numéricos. O GTA lê vírgula como fim do número. */
export function normalizeMetaNumbers(xml: string): string {
  return xml.replace(/\b(value|x|y|z|w)="\s*(-?\d+),(\d+)\s*"/g, '$1="$2.$3"')
}

/** Atributo numérico vazio, NaN ou Infinity (o parser do jogo para no item e o carro some). */
export function badNumbers(xml: string): string[] {
  const out: string[] = []
  for (const m of xml.matchAll(/<(\w+)\b[^>]*?\b(value|x|y|z|w)="([^"]*)"/g)) {
    const raw = m[3]!.trim()
    const numeric = /^-?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(raw)
    const boolish = /^(true|false)$/i.test(raw)
    if (raw === '' || /nan|infinity/i.test(raw) || (!numeric && !boolish && /^[-\d.,]+$/.test(raw))) out.push(`<${m[1]} ${m[2]}="${m[3]}">`)
  }
  return out
}

/** XML bem formado (tags abrem e fecham na ordem). Devolve o problema ou null. */
export function xmlProblem(xml: string): string | null {
  const body = xml.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
  const stack: string[] = []
  for (const m of body.matchAll(/<(\/?)([A-Za-z_][\w.:-]*)\b[^>]*?(\/?)>/g)) {
    if (m[3] === '/') continue
    if (m[1] !== '/') { stack.push(m[2]!); continue }
    const open = stack.pop()
    if (open !== m[2]) return `</${m[2]}> fecha ${open ? `<${open}>` : 'nada'}`
  }
  if (stack.length) return `<${stack[stack.length - 1]}> não fecha`
  if (/<[^>]*$/.test(body)) return 'tag cortada no fim do arquivo'
  return null
}

export type PackMeta = { name: string; kind: string | null; text: string }

/**
 * Tudo que o jogo cruza para spawnar: nome de spawn = <modelName> = .yft no stream; <txdName> = .ytd no stream
 * (ou vehshare do jogo); <handlingId> = <handlingName> de um handling.meta do pacote (se o pacote traz handling);
 * cada .meta com XML válido e números com ponto. Devolve a lista de problemas (vazia = ok).
 */
export function packProblems(v: Pick<Vehicle, 'name'>, stream: readonly string[], metas: readonly PackMeta[]): string[] {
  const out: string[] = []
  const files = new Set(stream.map((n) => n.toLowerCase()))
  for (const m of metas) {
    const x = xmlProblem(m.text)
    if (x) out.push(`${m.name}: XML inválido (${x}).`)
    const bad = badNumbers(m.text)
    if (bad.length) out.push(`${m.name}: número vazio ou inválido em ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` (+${bad.length - 3})` : ''}.`)
  }
  const spawn = spawnProblem(v, metas)
  if (spawn) out.push(spawn)
  const handlings = metas.filter((m) => m.kind === 'HANDLING_FILE').flatMap((m) => handlingNames(m.text))
  for (const e of metas.filter((m) => m.kind === 'VEHICLE_METADATA_FILE').flatMap((m) => vehicleEntries(m.text))) {
    if (!e.model) { out.push('vehicles.meta: <modelName> vazio.'); continue }
    if (!files.has(`${e.model}.yft`)) out.push(`"${e.model}": falta stream/${e.model}.yft (o <modelName> tem que ter o .yft com o mesmo nome).`)
    if (!e.txd) out.push(`"${e.model}": <txdName> vazio.`)
    else if (!/^vehshare/.test(e.txd) && !files.has(`${e.txd}.ytd`)) out.push(`"${e.model}": <txdName>${e.txd}</txdName> sem stream/${e.txd}.ytd.`)
    if (!e.handling) out.push(`"${e.model}": <handlingId> vazio.`)
    else if (handlings.length && !handlings.includes(e.handling)) out.push(`"${e.model}": <handlingId>${e.handling.toUpperCase()}</handlingId> não existe no handling.meta do pacote (tem: ${[...new Set(handlings)].map((h) => h.toUpperCase()).join(', ')}).`)
  }
  return out
}
