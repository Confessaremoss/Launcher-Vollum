// Texturas que o 3D do veículo usa: junta todos os dicionários do pacote (o .ytd do carro, o +hi.ytd,
// os outros .ytd e as embutidas no .yft), escolhe a textura certa de cada malha pelo parâmetro real
// do shader e registra o que faltou. Puro (sem Tauri) para dar para testar.
import type { TexInfo } from '../clothing/texture.ts'

export type ViewTex = TexInfo & {
  /** De onde veio (nome do arquivo + "embutida" quando é do .yft). */
  source: string
  /** Posição dentro do próprio dicionário (para decodificar de novo se o PNG do sidecar faltar). */
  index: number
}

export type TexList = { source: string; list: TexInfo[] | null; error?: string }

/** Prioridade: +hi.ytd (alta resolução) > .ytd do carro > outros .ytd > embutidas. Primeiro nome vence. */
export function mergeTextures(lists: TexList[]): { textures: ViewTex[]; log: string[] } {
  const byName = new Map<string, ViewTex>()
  const log: string[] = []
  for (const { source, list, error } of lists) {
    if (!list) { log.push(`${source}: não foi lido (${error ?? 'erro desconhecido'})`); continue }
    log.push(`${source}: ${list.length} textura(s)`)
    list.forEach((t, index) => {
      if (t.error) log.push(`${source} › ${t.name}: ${t.error}`)
      const key = t.name.toLowerCase()
      if (!byName.has(key)) byName.set(key, { ...t, source, index })
    })
  }
  return { textures: [...byName.values()], log }
}

/** Textura do 3D de cada malha: o DiffuseSampler do shader; sem ele, a primeira que não é normal/spec. */
export function diffuseOf(p: { samplers?: Record<string, string>; textures: string[] }): string | null {
  const s = p.samplers ?? {}
  const direct = s.DiffuseSampler ?? s.TextureSampler ?? s.DiffuseSampler2
  if (direct) return direct.toLowerCase()
  return p.textures.find((t) => !/(_n|_s|_nrm|_spec|normal|spec)(\b|$)/i.test(t))?.toLowerCase() ?? p.textures[0]?.toLowerCase() ?? null
}

/** Texturas do jogo que todo carro usa e que não vêm no pacote (ficam no vehshare.ytd do GTA V). */
export const GAME_SHARED = /^(vehicle_generic|vehicle_genericmud|vehshare|vehicle_lights|vehicle_light|vehiclelight|vehicle_dash)/i

export type Coverage = {
  meshes: number
  textured: number
  /** Textura que alguma malha pede e não existe em nenhum dicionário carregado (nome → malhas). */
  missing: Map<string, number>
  /** Malhas sem nenhuma textura no shader. */
  noTexture: number
}

export function coverage(parts: Array<{ samplers?: Record<string, string>; textures: string[] }>, available: Iterable<string>): Coverage {
  const have = new Set([...available].map((n) => n.toLowerCase()))
  const missing = new Map<string, number>()
  let textured = 0
  let noTexture = 0
  for (const p of parts) {
    const d = diffuseOf(p)
    if (!d) { noTexture++; continue }
    if (have.has(d)) textured++
    else missing.set(d, (missing.get(d) ?? 0) + 1)
  }
  return { meshes: parts.length, textured, missing, noTexture }
}

/** Resumo de uma linha para o usuário, com a causa provável de cada falta. */
export function coverageText(c: Coverage): string {
  if (!c.meshes) return 'Nenhuma malha carregada.'
  const parts = [`${c.textured}/${c.meshes - c.noTexture} malhas com textura`]
  const shared = [...c.missing.keys()].filter((n) => GAME_SHARED.test(n))
  const pack = [...c.missing.keys()].filter((n) => !GAME_SHARED.test(n))
  if (pack.length) parts.push(`faltam no pacote: ${pack.slice(0, 6).join(', ')}${pack.length > 6 ? ` +${pack.length - 6}` : ''}`)
  if (shared.length) parts.push(`do jogo (vehshare.ytd, não vem no addon): ${shared.slice(0, 4).join(', ')}${shared.length > 4 ? ` +${shared.length - 4}` : ''}`)
  if (c.noTexture) parts.push(`${c.noTexture} sem textura no shader`)
  return parts.join(' · ')
}

/**
 * Triângulos UV prontos para desenhar: cada triângulo é trazido para o quadrado 0–1 pelo piso do seu
 * centro (UV repetido do GTA fica fora de 0–1 e antes saía do canvas). Sem inverter V: o GTA e o
 * canvas usam origem no canto de cima.
 */
export function wrapUvTriangles(uv: ArrayLike<number>): Float32Array {
  const out = new Float32Array(uv.length - (uv.length % 6))
  for (let i = 0; i + 5 < uv.length; i += 6) {
    const cu = Math.floor((uv[i]! + uv[i + 2]! + uv[i + 4]!) / 3)
    const cv = Math.floor((uv[i + 1]! + uv[i + 3]! + uv[i + 5]!) / 3)
    const ok = [0, 1, 2, 3, 4, 5].every((k) => Number.isFinite(uv[i + k]!))
    for (let k = 0; k < 6; k += 2) {
      out[i + k] = ok ? uv[i + k]! - cu : 0
      out[i + k + 1] = ok ? uv[i + k + 1]! - cv : 0
    }
  }
  return out
}

/** Entrada da lista do Texture Studio: textura do pacote ou só o nome que o shader pede. */
export type Slot = {
  name: string
  /** A imagem, se algum dicionário carregado tem. */
  tex: ViewTex | null
  /** Malhas que usam como difusa ou livery. */
  meshes: number
  /** Por que não tem imagem (quando tex é null). */
  reason: string | null
}

/**
 * Lista do Texture Studio: toda textura dos dicionários + todo nome que os shaders pedem, mesmo sem
 * imagem. Antes só o .ytd entrava: sem .ytd legível a tela ficava vazia e o UV ficava inacessível.
 */
export function buildSlots(parts: Array<{ samplers?: Record<string, string>; textures: string[] }>, view: ViewTex[]): Slot[] {
  const count = new Map<string, number>()
  for (const p of parts) {
    for (const n of new Set([diffuseOf(p), p.samplers?.DiffuseSampler2?.toLowerCase() ?? null].filter(Boolean) as string[])) count.set(n, (count.get(n) ?? 0) + 1)
  }
  const byName = new Map(view.map((t) => [t.name.toLowerCase(), t]))
  const names = [...new Set([...view.map((t) => t.name.toLowerCase()), ...count.keys()])]
  return names
    .map((n) => {
      const tex = byName.get(n) ?? null
      return { name: tex?.name ?? n, tex, meshes: count.get(n) ?? 0, reason: tex ? null : GAME_SHARED.test(n) ? 'textura do jogo (vehshare.ytd), não vem no addon' : 'não está em nenhum .ytd carregado nem embutida no .yft' }
    })
    // Em uso primeiro, depois as que têm imagem.
    .sort((a, b) => Number(b.meshes > 0) - Number(a.meshes > 0) || Number(!!b.tex) - Number(!!a.tex) || a.name.localeCompare(b.name))
}
