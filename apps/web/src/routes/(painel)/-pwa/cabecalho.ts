// `head` do painel instalável. Fica à parte porque vai no pacote principal.
/** Igual a `--color-bg` e ao `theme_color` do manifesto (`pwa.test.ts` confere). */
export const COR_DO_TEMA = '#fefefe';

/** Na vitrine (`org` do host) nada: o app instalável existe só no domínio raiz. */
export function cabecalhoPwa(org: unknown) {
  if (org) return {};
  return {
    meta: [
      { name: 'theme-color', content: COR_DO_TEMA },
      { name: 'mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-title', content: 'Imobiliary' },
    ],
    links: [
      { rel: 'manifest', href: '/pwa/painel.webmanifest' },
      { rel: 'apple-touch-icon', href: '/pwa/apple-touch-icon.png' },
      { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/pwa/icone-192.png' },
    ],
  };
}
