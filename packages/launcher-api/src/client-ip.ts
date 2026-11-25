/**
 * IP do cliente a partir do x-forwarded-for, lido de trás para frente: o começo da lista o cliente pode inventar,
 * o fim é escrito pelos proxies. `trustedHops` = quantos proxies confiáveis existem depois do que viu o cliente.
 * Calibrar em staging (ver docs/RODAR-LOCAL.md): mande um x-forwarded-for falso e confira qual posição muda.
 * Devolve '' quando não dá para saber.
 */
export function clientIp(headers: Headers, trustedHops: number): string {
  const parts = (headers.get('x-forwarded-for') ?? '').split(',').map((p) => p.trim()).filter(Boolean)
  const ip = parts[parts.length - 1 - trustedHops] ?? ''
  const v4 = /^(\d{1,3})(\.\d{1,3}){3}$/.test(ip) && ip.split('.').every((n) => Number(n) <= 255)
  const v6 = /^[0-9a-fA-F:]{2,45}$/.test(ip) && ip.includes(':')
  return v4 || v6 ? ip : ''
}
