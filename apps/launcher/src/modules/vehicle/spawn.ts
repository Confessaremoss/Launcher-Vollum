// Conferência de spawn do pacote de carro (puro, sem Tauri: testável).
import type { Vehicle } from './store'

/** Nomes de modelo (modelName) declarados nos vehicles.meta. */
export function modelNames(xml: string): string[] {
  return [...xml.matchAll(/<modelName>\s*([^<\s]+)\s*<\/modelName>/gi)].map((m) => m[1]!.toLowerCase())
}

/** O carro só spawna pelo nome se um vehicles.meta registrado declarar o modelName do .yft. */
export function spawnProblem(v: Pick<Vehicle, 'name'>, metas: Array<{ kind: string | null; text: string }>): string | null {
  const declared = metas.filter((m) => m.kind === 'VEHICLE_METADATA_FILE').flatMap((m) => modelNames(m.text))
  if (!metas.some((m) => m.kind === 'VEHICLE_METADATA_FILE')) return null // substituição de carro do jogo: o nome já existe
  if (!declared.includes(v.name.toLowerCase())) return `O vehicles.meta não declara o modelo "${v.name}" (declara: ${declared.join(', ') || 'nenhum'}). O carro não spawna com esse nome; o <modelName> tem que ser igual ao nome do .yft.`
  return null
}

