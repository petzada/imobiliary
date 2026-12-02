// Cores do mapa. Nenhuma é escolhida solta: cada uma é um token do design system (o mesmo valor de
// `packages/ui/src/styles/tokens.css`, conferido no teste) ou um tom dele, com a matiz do token e
// claridade e saturação próprias. O estilo é montado antes de a página ter CSS, por isso os
// valores estão aqui e não em `getComputedStyle`.

export const TOKENS = {
  surface: '#ffffff',
  ink: '#000000',
  action: '#0096f7',
  evergreen: '#375033',
  danger: '#c22d00',
} as const;
export type Token = keyof typeof TOKENS;

type Rgb = [number, number, number];

const channels = (hex: string) =>
  [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255) as Rgb;

function hue(hex: string) {
  const [r, g, b] = channels(hex);
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  if (!delta) return 0;
  const sector =
    max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return (sector * 60 + 360) % 360;
}

/** Tom de um token: a matiz dele, com a claridade e a saturação (HSL, 0 a 1) pedidas. */
export function tone(token: Token, lightness: number, saturation: number) {
  const h = hue(TOKENS[token]);
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const channel = (offset: number) => {
    const k = (offset + h / 30) % 12;
    const value = lightness - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** Razão de contraste do WCAG 2 entre duas cores opacas. */
export function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, b] = channels(hex).map((c) =>
      c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
    ) as Rgb;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** Tudo sobre o que um rótulo pode cair. Os prédios mudam de tom com a luz: vale o do telhado. */
export const SURFACES = {
  ground: tone('danger', 0.93, 0.14),
  block: tone('danger', 0.915, 0.14),
  work: tone('danger', 0.9, 0.05),
  wood: tone('evergreen', 0.8, 0.3),
  park: tone('evergreen', 0.84, 0.34),
  grass: tone('evergreen', 0.88, 0.3),
  water: tone('action', 0.83, 0.62),
  road: TOKENS.surface,
  path: tone('danger', 0.97, 0.2),
  house: tone('danger', 0.935, 0.32),
  tower: tone('danger', 0.98, 0.25),
  shop: tone('action', 0.96, 0.12),
  plant: tone('danger', 0.94, 0.04),
} as const;

export const PALETTE = {
  ...SURFACES,
  /** Volume do imóvel exato: o azul de ação, claro; o selecionado, um passo mais forte (RF-24). */
  listing: tone('action', 0.74, 0.95),
  listingSelected: tone('action', 0.64, 0.95),
  roadCasing: tone('danger', 0.76, 0.1),
  rail: tone('danger', 0.66, 0.06),
  waterLine: tone('action', 0.76, 0.55),
  halo: TOKENS.surface,
  sky: tone('action', 0.86, 0.6),
  horizon: tone('danger', 0.96, 0.3),
  sunlight: tone('danger', 0.98, 1),
  shade: tone('danger', 0.3, 0.1),
} as const;

/** Cores de texto do mapa: todas com 4,5:1 ou mais sobre qualquer superfície (RNF-41). */
export const TEXT = {
  road: tone('danger', 0.24, 0.16),
  town: TOKENS.ink,
  place: tone('danger', 0.3, 0.1),
  poi: tone('danger', 0.24, 0.16),
  park: tone('evergreen', 0.2, 0.3),
} as const;

/** Ponto de cada categoria de entorno; as demais usam a cor do texto. */
export const POI_DOT = {
  parque: TOKENS.evergreen,
  estacao: TOKENS.ink,
  saude: TOKENS.danger,
} as const;
