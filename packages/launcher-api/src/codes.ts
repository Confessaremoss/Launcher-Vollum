// Código curto que a pessoa confere no navegador ao conectar o Launcher.
// Sem 0/O, 1/I e sem vogais (evita palavras e confusão): 28 símbolos, 8 posições ≈ 3,8·10^11 combinações.
export const USER_CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ23456789'

export function newUserCode(): string {
  const out: string[] = []
  const buf = new Uint8Array(1)
  while (out.length < 8) {
    crypto.getRandomValues(buf)
    const v = buf[0]!
    if (v >= 252) continue // 252 = 28 * 9: descarta para não enviesar
    out.push(USER_CODE_ALPHABET[v % 28]!)
  }
  return `${out.slice(0, 4).join('')}-${out.slice(4).join('')}`
}

export function normalizeUserCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[\s-]/g, '')
  if (raw.length !== 8) return null
  for (const ch of raw) if (!USER_CODE_ALPHABET.includes(ch)) return null
  return `${raw.slice(0, 4)}-${raw.slice(4)}`
}
