/** Próximo passo da tela de login depois de cada consulta ao servidor (connect_poll). */
export type PollStep =
  | { kind: 'wait' }
  | { kind: 'done' }
  | { kind: 'stop'; message: string }
  | { kind: 'restart'; message: string }

export function afterPoll(status: string): PollStep {
  switch (status) {
    case 'pending':
      return { kind: 'wait' }
    case 'ok':
      return { kind: 'done' }
    case 'denied':
      return { kind: 'stop', message: 'Conexão recusada no navegador.' }
    case 'expired':
      return { kind: 'stop', message: 'O código venceu. Gere um novo.' }
    case 'device_reset':
      return { kind: 'restart', message: 'Este PC tinha sido revogado. Geramos uma chave nova: aprove o novo código.' }
    default:
      return { kind: 'stop', message: 'Resposta inesperada do servidor.' }
  }
}

export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
