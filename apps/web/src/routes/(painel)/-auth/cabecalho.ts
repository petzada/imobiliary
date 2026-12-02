// Separado da `Tela`: o `head` vai no pacote principal e não pode arrastar o cliente de
// autenticação para as outras páginas.
import uiCss from '@imobiliary/ui/styles.css?url';

import authCss from './auth.css?url';
import { titulos } from '../-titulos';

export const cabecalho = (titulo: string) => () => ({
  meta: [
    { title: `${titulo} · ${titulos.marca}` },
    // Os links de e-mail levam tokens na URL.
    { name: 'referrer', content: 'strict-origin' },
  ],
  links: [
    { rel: 'stylesheet', href: uiCss },
    { rel: 'stylesheet', href: authCss },
  ],
});
