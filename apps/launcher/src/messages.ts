import { tr } from './i18n/index.ts'
/** Mensagens para os códigos de erro da API do Launcher e do núcleo Rust. */
export const MESSAGES: Record<string, string> = {
  codigo_invalido: 'O pedido de conexão venceu ou não vale mais. Tente de novo.',
  mfa_obrigatorio: 'Confirme a verificação em duas etapas no site para aprovar.',
  muitas_tentativas: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
  tente_de_novo: 'Não foi possível gerar o código agora. Tente de novo.',
  dispositivo_revogado: 'Este PC foi revogado. Conecte de novo para registrá-lo como novo dispositivo.',
  sessao_invalida: 'Sua sessão terminou. Entre de novo.',
  sessao_expirada: 'Sua sessão expirou. Entre de novo.',
  sem_sessao: 'Entre na sua conta.',
  sem_conexao_pendente: 'Comece a conexão de novo.',
  assinatura_invalida: 'O relógio do PC parece errado ou a requisição foi alterada. Confira data e hora do Windows.',
  requisicao_invalida: 'Dados inválidos. Confira os campos.',
  requisicao_grande: 'Dados grandes demais.',
  nao_encontrado: 'Não encontrado.',
  erro_interno: 'Erro no servidor do VELLUM. Tente de novo em instantes.',
  rede: 'Sem conexão com o servidor do VELLUM.',
  navegador: 'Não foi possível abrir o navegador. Abra o endereço manualmente.',
  loopback: 'Não foi possível preparar a conexão neste PC. Verifique se o antivírus/firewall não está bloqueando o VELLUM.',
  url_nao_permitida: 'Endereço não permitido.',
  api_insegura: 'Configuração inválida do Launcher (servidor sem HTTPS).',
  chave_dispositivo: 'Não foi possível acessar a chave de segurança deste PC.',
  cofre: 'Não foi possível acessar o cofre de credenciais do Windows.',
  resposta_invalida: 'Resposta inesperada do servidor.',
  licenca_em_outro_pc: 'Esta licença já está presa a outro PC. Peça o reset de HWID ao suporte.',
  licenca_vencida: 'Esta licença venceu.',
  key_invalida: 'Key inválida ou já usada.',
  conta_banida: 'Sua conta está suspensa. Fale com o suporte.',
  export_invalido: 'Não foi possível montar o arquivo exportado.',
  sem_tokens: 'Seus tokens do plano FREE acabaram. Ative uma KEY PRO para exportar sem limite.',
  recurso_pro: 'Recurso exclusivo do plano PRO. Ative uma KEY PRO em Licenças.',
  key_free_necessaria: 'O plano FREE precisa de uma key grátis ativada neste PC. Pegue com /key no Discord do VELLUM e ative em Licenças.',
  key_free_ja_usada: 'Este PC ou esta conta já usou uma key grátis. A key grátis é uma por PC e fica presa a ele.',
  dispositivo_banido: 'Este PC foi bloqueado pelo administrador.',
  email_ou_key_invalidos: 'E-mail ou key inválidos. Confira os dois (a key é a VLM-XXXX-XXXX-XXXX-XXXX).',
  key_ja_vinculada: 'Esta key já está vinculada a um e-mail. Se é a sua, use Entrar.',
  email_key_nao_vinculados: 'Este e-mail e esta key não estão vinculados. Primeiro acesso? Use Registrar.',
  modo_invalido: 'Escolha Registrar ou Entrar.',
  conta_ja_tem_key: 'Esta conta já tem key: entre com a key que já está nela. Keys novas você resgata em Licenças depois de entrar.',
  key_vencida: 'Esta key passou do prazo para resgatar.',
  key_esgotada: 'Esta key já atingiu o limite de usos.',
  key_ja_resgatada: 'Você já resgatou esta key nesta conta.',
  key_ja_usada_neste_pc: 'Esta key já foi usada neste PC (vale uma vez por PC).',
  plano_mudou: 'Seu plano mudou durante a exportação. Nada foi cobrado; exporte de novo.',
  idempotencia_conflito: 'Exportação repetida com dados diferentes: recusada por segurança. Tente de novo.',
  export_pasta: 'Não foi possível salvar em Downloads\\VELLUM. Confira as permissões da pasta.',
  rage_invalido: 'O arquivo ou os dados de conversão são inválidos.',
  rage_tamanho: 'O arquivo excede os limites de conversão.',
  rage_parse: 'Não foi possível ler o arquivo .ydr ou .ytd.',
  rage_glb: 'Não foi possível converter o modelo para GLB.',
  rage_write: 'Não foi possível gerar o arquivo .ytd.',
  explorer_pasta: 'Não foi possível abrir essa pasta.',
  explorer_arquivo: 'Arquivo não encontrado.',
  explorer_tipo: 'O Explorer não abre esse tipo de arquivo.',
  explorer_grande: 'Arquivo grande demais para abrir aqui.',
  explorer_sem_gta: 'Não achei o GTA5.exe nessa pasta. Configure a pasta raiz do GTA V na barra de status do Início.',
  explorer_chaves: 'Não foi possível ler as chaves do seu GTA5.exe. Confira se a instalação é original e está atualizada.',
  explorer_rpf: 'Não foi possível ler esse .rpf.',
  explorer_rpf_chaves: 'Esse .rpf é criptografado. Carregue as chaves do seu GTA V primeiro.',
  explorer_rpf_grande: 'Esse .rpf é grande demais para abrir inteiro. Use "Indexar roupas base" para os archives do jogo.',
  explorer_rpf_fechado: 'Abra o .rpf de novo.',
  explorer_falhou: 'A operação falhou. Tente de novo.',
  cw_ausente: 'O leitor de arquivos do GTA (vellum-cw) não está instalado junto do launcher. Reinstale o VELLUM.',
  cw_falhou: 'O leitor de arquivos do GTA parou de responder. Tente de novo.',
  cw_erro: 'O leitor de arquivos do GTA não conseguiu',
  erro_desconhecido: 'Algo deu errado. Tente de novo.',
}

export type LauncherError = { status: number; code: string }

export function isLauncherError(e: unknown): e is LauncherError {
  return typeof e === 'object' && e !== null && typeof (e as LauncherError).code === 'string'
}

/** Erro com texto pronto para o usuário (validação local da exportação, dados do pacote). */
export class UserError extends Error {}

export function errorMessage(e: unknown): string {
  // tr(): textos fixos saem no idioma escolhido; mensagens montadas com valores ficam no texto-fonte.
  if (e instanceof UserError && e.message) return tr(e.message)
  if (isLauncherError(e) && MESSAGES[e.code]) {
    const detail = (e as { detail?: unknown }).detail
    return typeof detail === 'string' && detail ? `${tr(MESSAGES[e.code]!)} (${detail})` : tr(MESSAGES[e.code]!)
  }
  return tr(MESSAGES.erro_desconhecido!)
}
