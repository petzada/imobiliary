// Títulos de aba das telas do painel. O `head` das rotas vai no pacote principal, o mesmo da
// vitrine: só isto pode ir com ele. Os demais textos ficam em `-auth/textos` e `-org/textos`,
// que reaproveitam estes e só baixam com a tela.
export const titulos = {
  marca: 'Imobiliary',
  entrar: 'Entrar',
  criarConta: 'Criar conta',
  recuperarSenha: 'Recuperar senha',
  novaSenha: 'Nova senha',
  confirmarEmail: 'Confirmar e-mail',
  codigoTitulo: 'Código de verificação',
  duasEtapas: 'Verificação em duas etapas',
  primeirosPassos: 'Primeiros passos',
} as const;

export const titulosOrg = {
  inicio: 'Início',
  criarTitulo: 'Sua organização',
} as const;
