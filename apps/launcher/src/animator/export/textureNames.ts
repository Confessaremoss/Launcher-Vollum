// Nomes do .ytd da arma e das texturas dentro dele (o que o shader do .ydr e o weaponarchetypes procuram).

/** Nome de arquivo/textura que o GTA aceita sem surpresa: minúsculas, números e _ (até 63). */
export const validTexName = (s: string) => /^[a-z0-9_]{1,63}$/.test(s)

/** Sugestão a partir do nome do material: minúsculas e só [a-z0-9_]. */
export const suggestTexName = (material: string) => material.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 63) || 'textura'

/** Confere o nome do .ytd e os nomes das texturas; devolve o problema ou null. */
export function ytdProblem(ytdName: string, textures: string[]): string | null {
  if (!validTexName(ytdName)) return 'Nome do .ytd inválido: use minúsculas, números e _ (até 63).'
  if (!textures.length) return 'Nenhuma textura nova. Troque a textura de algum material primeiro.'
  if (textures.length > 32) return 'No máximo 32 texturas por .ytd.'
  const bad = textures.find((t) => !validTexName(t))
  if (bad !== undefined) return `Nome de textura inválido: "${bad}" (minúsculas, números e _).`
  const dup = textures.find((t, i) => textures.indexOf(t) !== i)
  if (dup) return `Duas texturas com o mesmo nome: "${dup}".`
  return null
}
