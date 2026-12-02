/**
 * Pins do mapa (E03-05). Sem React: pode ser importado por `packages/map`
 * como `@imobiliary/ui/pins`.
 *
 * O sprite é gerado no build (`pnpm --filter @imobiliary/ui build`) em
 * `packages/ui/dist/sprite/` como `pins.json`, `pins.png`, `pins@2x.json` e `pins@2x.png`,
 * também acessíveis por `@imobiliary/ui/sprite/pins.json` (e os demais nomes).
 *
 * O MapLibre pede `<url>.json`, `<url>.png` e as versões `@2x` a partir de uma URL base,
 * então os quatro arquivos precisam ser servidos lado a lado com o nome intacto. No app:
 *
 *   node ../../packages/ui/scripts/gera-sprite.mjs --saida public/sprites
 *
 * e, no estilo do mapa, com URL absoluta:
 *
 *   sprite: [{ id: PIN_SPRITE_ID, url: `${location.origin}${PIN_SPRITE_PATH}` }]
 *   layout: { 'icon-image': pinImage('casa', 'venda') }
 */
export const PIN_SPRITE_ID = 'pins';
/** Caminho combinado no app para a URL base do sprite (sem extensão). */
export const PIN_SPRITE_PATH = '/sprites/pins';
/** Lado de cada pin em px CSS (o arquivo @2x tem o dobro). */
export const PIN_SIZE = 40;

export const PIN_KINDS = ['casa', 'apartamento'] as const;
/** Venda em preto, locação em Evergreen; azul só para o imóvel selecionado. */
export const PIN_STATES = ['venda', 'locacao', 'selecionado'] as const;

export type PinKind = (typeof PIN_KINDS)[number];
export type PinState = (typeof PIN_STATES)[number];
export type PinName = `${PinKind}-${PinState}`;

export const PIN_NAMES = PIN_KINDS.flatMap((kind) =>
  PIN_STATES.map((state) => `${kind}-${state}`),
) as PinName[];

/** Nome da imagem para `icon-image` no MapLibre, com o prefixo do sprite. */
export function pinImage(kind: PinKind, state: PinState): string {
  return `${PIN_SPRITE_ID}:${kind}-${state}`;
}
