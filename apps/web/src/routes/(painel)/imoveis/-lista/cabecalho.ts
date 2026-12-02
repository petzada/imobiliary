// Separado da tela: o `head` vai no pacote principal e só pode levar os endereços dos estilos.
import uiCss from '@imobiliary/ui/styles.css?url';

import imoveisCss from './imoveis.css?url';

export const cabecalhoImoveis = () => ({
  meta: [{ title: 'Imóveis · Imobiliary' }],
  links: [
    { rel: 'stylesheet', href: uiCss },
    { rel: 'stylesheet', href: imoveisCss },
  ],
});
