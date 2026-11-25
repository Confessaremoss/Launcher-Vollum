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

/** Erro ao consultar: passageiro (rede, servidor, limite) continua tentando; o resto encerra o pedido. */
export function afterPollError(e: unknown): 'retry' | 'stop' {
  if (typeof e !== 'object' || e === null) return 'stop'
  const { status, code } = e as { status?: number; code?: string }
  if (code === 'rede' || code === 'muitas_tentativas') return 'retry'
  if (typeof status === 'number' && status >= 500) return 'retry'
  return 'stop'
}
