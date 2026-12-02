// Gera o sprite de pins para o MapLibre (E03-05): pins.json/png e pins@2x.json/png.
// Uso: node scripts/gera-sprite.mjs [--saida <pasta>] (padrão: dist/sprite).
// Como servir e referenciar no mapa: ver src/pins.ts.
import { Resvg } from '@resvg/resvg-js';
import { Building2, House } from 'lucide-react';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PIN_KINDS, PIN_SIZE, PIN_SPRITE_ID, PIN_STATES } from '../src/pins.ts';

const GLYPHS = { casa: House, apartamento: Building2 };
// Fundo e traço de cada estado, pelos tokens (única fonte de cor).
const COLORS = {
  venda: ['color-ink', 'color-surface'],
  locacao: ['color-evergreen', 'color-surface'],
  selecionado: ['color-action', 'color-on-action'],
};
const GLYPH_SIZE = 20;
const GLYPH_STROKE = 1.75;
const BORDER = 2;

const tokens = readFileSync(resolve(import.meta.dirname, '../src/styles/tokens.css'), 'utf8');
function token(name) {
  const match = tokens.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})\\b`, 'i'));
  if (!match) throw new Error(`Token --${name} não encontrado em tokens.css`);
  return match[1];
}

function pinSvg(kind, state, x, y) {
  const [fill, stroke] = COLORS[state].map(token);
  const center = PIN_SIZE / 2;
  const offset = (PIN_SIZE - GLYPH_SIZE) / 2;
  const glyph = renderToStaticMarkup(
    createElement(GLYPHS[kind], {
      x: offset,
      y: offset,
      size: GLYPH_SIZE,
      strokeWidth: GLYPH_STROKE,
      color: stroke,
    }),
  );
  return (
    `<g transform="translate(${x} ${y})">` +
    `<circle cx="${center}" cy="${center}" r="${center - BORDER}" fill="${fill}" ` +
    `stroke="${token('color-surface')}" stroke-width="${BORDER}"/>${glyph}</g>`
  );
}

/** Monta o sprite na escala pedida. Devolve { json, png } (png em Buffer). */
export function buildSprite(pixelRatio) {
  const json = {};
  const cells = PIN_KINDS.flatMap((kind, row) =>
    PIN_STATES.map((state, column) => {
      const x = column * PIN_SIZE;
      const y = row * PIN_SIZE;
      json[`${kind}-${state}`] = {
        x: x * pixelRatio,
        y: y * pixelRatio,
        width: PIN_SIZE * pixelRatio,
        height: PIN_SIZE * pixelRatio,
        pixelRatio,
      };
      return pinSvg(kind, state, x, y);
    }),
  );
  const width = PIN_STATES.length * PIN_SIZE;
  const height = PIN_KINDS.length * PIN_SIZE;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}">${cells.join('')}</svg>`;
  const png = new Resvg(svg, { fitTo: { mode: 'zoom', value: pixelRatio } }).render().asPng();
  return { json, png };
}

/** Grava os quatro arquivos em `outDir` e devolve os caminhos. */
export function writeSprite(outDir) {
  mkdirSync(outDir, { recursive: true });
  return [1, 2].flatMap((pixelRatio) => {
    const { json, png } = buildSprite(pixelRatio);
    const base = join(outDir, PIN_SPRITE_ID + (pixelRatio > 1 ? `@${pixelRatio}x` : ''));
    writeFileSync(`${base}.json`, `${JSON.stringify(json, null, 2)}\n`);
    writeFileSync(`${base}.png`, png);
    return [`${base}.json`, `${base}.png`];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const index = process.argv.indexOf('--saida');
  const outDir = resolve(index > 0 ? process.argv[index + 1] : 'dist/sprite');
  for (const file of writeSprite(outDir)) console.log(file);
}
