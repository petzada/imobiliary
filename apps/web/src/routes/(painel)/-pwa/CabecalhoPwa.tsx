// Manifesto e metadados do painel instalável. O React 19 os leva para o `<head>`; como vão no
// componente do layout, e não no `head` da rota, nada disso entra no pacote da vitrine.
/** Igual a `--color-bg` e ao `theme_color` do manifesto (`pwa.test.ts` confere). */
export const COR_DO_TEMA = '#fefefe';

export function CabecalhoPwa() {
  return (
    <>
      <link rel="manifest" href="/pwa/painel.webmanifest" />
      <link rel="apple-touch-icon" href="/pwa/apple-touch-icon.png" />
      <link rel="icon" type="image/png" sizes="192x192" href="/pwa/icone-192.png" />
      <meta name="theme-color" content={COR_DO_TEMA} />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content="Imobiliary" />
    </>
  );
}
