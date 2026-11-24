/** Mensagens para os códigos de erro da API do Launcher e do núcleo Rust. */
export const MESSAGES: Record<string, string> = {
  credenciais_invalidas: 'E-mail ou senha inválidos, ou e-mail ainda não confirmado.',
  muitas_tentativas: 'Muitas tentativas. Aguarde alguns minutos.',
  codigo_invalido: 'Código inválido ou expirado.',
  mfa_ja_ativo: 'A verificação em duas etapas já está ativa.',
  falha_mfa: 'Não foi possível iniciar a ativação. Tente de novo.',
  dispositivo_revogado: 'Este PC foi revogado. Entre de novo para registrá-lo como novo dispositivo.',
  sessao_invalida: 'Sua sessão terminou. Entre de novo.',
  sessao_expirada: 'Sua sessão expirou. Entre de novo.',
  sem_sessao: 'Entre na sua conta.',
  assinatura_invalida: 'O relógio do PC parece errado ou a requisição foi alterada. Confira data e hora do Windows.',
  requisicao_invalida: 'Dados inválidos. Confira os campos.',
  requisicao_grande: 'Dados grandes demais.',
  nao_encontrado: 'Não encontrado.',
  erro_interno: 'Erro no servidor do VELLUM. Tente de novo em instantes.',
  rede: 'Sem conexão com o servidor do VELLUM.',
  api_insegura: 'Configuração inválida do Launcher (servidor sem HTTPS).',
  chave_dispositivo: 'Não foi possível acessar a chave de segurança deste PC.',
  cofre: 'Não foi possível acessar o cofre de credenciais do Windows.',
  resposta_invalida: 'Resposta inesperada do servidor.',
  sem_login_pendente: 'Faça o login de novo.',
  sem_mfa_pendente: 'Comece a ativação de novo.',
  erro_desconhecido: 'Algo deu errado. Tente de novo.',
}

export type LauncherError = { status: number; code: string }

export function isLauncherError(e: unknown): e is LauncherError {
  return typeof e === 'object' && e !== null && typeof (e as LauncherError).code === 'string'
}

export function errorMessage(e: unknown): string {
  if (isLauncherError(e) && MESSAGES[e.code]) return MESSAGES[e.code]!
  return MESSAGES.erro_desconhecido!
}
