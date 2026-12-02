// Textos das telas de entrada (T7), juntos para revisão (PRD §19.6, item 6).
import { SENHA_MINIMA } from '../../../server/auth/regras';

export const textos = {
  marca: 'Imobiliary',
  entrar: 'Entrar',
  criarConta: 'Criar conta',
  jaTenhoConta: 'Já tenho conta',
  esqueciSenha: 'Esqueci a senha',
  recuperarSenha: 'Recuperar senha',
  novaSenha: 'Nova senha',
  repetirSenha: 'Repita a senha',
  salvarSenha: 'Salvar senha',
  senhaAlterada: 'Senha alterada',
  pedirNovoLink: 'Pedir novo link',
  enviarLink: 'Enviar link',
  receberLink: 'Receber link por e-mail',
  google: 'Continuar com Google',
  nome: 'Nome',
  email: 'E-mail',
  senha: 'Senha',
  aguarde: 'Aguarde…',
  voltar: 'Voltar',
  confiraEmail: 'Confira seu e-mail',
  reenviar: 'Reenviar e-mail',
  reenviado: 'E-mail reenviado',
  confirmarEmail: 'Confirmar e-mail',
  emailConfirmado: 'E-mail confirmado',
  linkInvalido: 'Link inválido ou vencido',
  codigoTitulo: 'Código de verificação',
  codigo: 'Código de 6 números',
  codigoReserva: 'Código reserva',
  usarReserva: 'Usar código reserva',
  usarAplicativo: 'Usar o aplicativo',
  confirmar: 'Confirmar',
  duasEtapas: 'Verificação em duas etapas',
  duasEtapasAtivada: 'Ativada nesta conta',
  ativar: 'Ativar',
  desativar: 'Desativar',
  qr: 'Código QR para o aplicativo autenticador',
  chave: 'Chave',
  guardeCodigos: 'Guarde os códigos reserva',
  concluir: 'Concluir',
  irAoPainel: 'Ir para o painel',
  sair: 'Sair',
} as const;

export const validacao = {
  senhaVazia: 'Digite a senha',
  senhaCurta: `Use pelo menos ${SENHA_MINIMA} caracteres`,
  senhaLonga: 'Use no máximo 128 caracteres',
  senhasDiferentes: 'As senhas não são iguais',
  codigo: 'Digite os 6 números',
  reserva: 'Digite o código',
} as const;

const GENERICO = 'Algo deu errado. Tente de novo';

const POR_CODIGO: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'E-mail ou senha incorretos',
  CONTA_BLOQUEADA: 'Muitas tentativas. Aguarde 15 minutos ou crie uma nova senha',
  CAPTCHA_INVALIDO: 'Não foi possível confirmar que você é uma pessoa',
  VALIDACAO: 'Confira os campos',
  PASSWORD_TOO_SHORT: validacao.senhaCurta,
  PASSWORD_TOO_LONG: validacao.senhaLonga,
  INVALID_TOKEN: textos.linkInvalido,
  INVALID_PASSWORD: 'Senha incorreta',
  INVALID_CODE: 'Código inválido',
  INVALID_BACKUP_CODE: 'Código inválido',
  INVALID_TWO_FACTOR_COOKIE: 'O tempo acabou. Entre de novo',
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: 'Muitas tentativas. Entre de novo',
  ACCOUNT_TEMPORARILY_LOCKED: 'Muitas tentativas. Aguarde 15 minutos',
  ADMIN_EXIGE_2FA: 'Obrigatória nesta conta',
  servico_indisponivel: 'Serviço indisponível. Tente de novo',
};

export const SEM_CONEXAO = 'Sem conexão. Tente de novo';

export function mensagemDeErro(erro: { status?: number; code?: string | undefined }): string {
  const porCodigo = erro.code ? POR_CODIGO[erro.code] : undefined;
  if (porCodigo) return porCodigo;
  return erro.status === 429 ? 'Muitas tentativas. Tente mais tarde' : GENERICO;
}

/** `?erro=` com que o servidor devolve à tela de entrada. */
export const ERROS_DE_ENTRADA: Record<string, string> = {
  link: textos.linkInvalido,
  segundo_fator: 'Entre com e-mail, senha e código',
  google: 'Não foi possível entrar com o Google',
};
