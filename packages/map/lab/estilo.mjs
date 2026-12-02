// Capturas de referência do estilo (E05-03) para a revisão de realismo (E20-06): vários zooms, de
// cima e inclinado, desktop e celular, com GPU. Também conta os rótulos de cada perfil.
// Navegador sem janela (a GPU continua acelerada pelo ANGLE). Uso, com o Worker de tiles e o
// `serve.mjs` no ar:
//   node packages/map/lab/estilo.mjs [--url http://127.0.0.1:8797/] [--tiles <url>] [--out <pasta>]
/* global window */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:8797/' },
    tiles: { type: 'string' },
    out: { type: 'string', default: 'docs/revisoes/capturas/E05-03' },
  },
});
const CENTRO = [-46.5322, -23.6545]; // Centro de Santo André, junto à estação
const VISTAS = [
  ['abc-z11-de-cima', { center: [-46.49, -23.69], zoom: 10.8 }],
  ['centro-z14-de-cima', { center: CENTRO, zoom: 14 }],
  ['centro-z15-inclinado', { center: CENTRO, zoom: 15.3, pitch: 55, bearing: -20 }],
  ['centro-z16-de-cima', { center: CENTRO, zoom: 16.2 }],
  ['centro-z17-inclinado', { center: CENTRO, zoom: 17.2, pitch: 60, bearing: 35 }],
  ['encosta-z15-inclinado', { center: [-46.3045, -23.778], zoom: 15, pitch: 65, bearing: 150 }],
  ['represa-z13-inclinado', { center: [-46.52, -23.77], zoom: 13, pitch: 50, bearing: 10 }],
];
const CELULAR = [
  ['celular-z15-de-cima', { center: CENTRO, zoom: 15 }],
  ['celular-z16-inclinado', { center: CENTRO, zoom: 16.5, pitch: 55, bearing: -20 }],
];

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  channel: 'chromium',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11'],
});
const errors = [];

async function capture(views, context, params = {}, shoot = true) {
  const page = await browser.newPage(context);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const url = new URL(values.url);
  if (values.tiles) url.searchParams.set('tiles', values.tiles);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  await page.goto(url.href);
  await page.waitForFunction('window.__mapReady === true', null, { timeout: 60_000 });
  await page.evaluate(() => window.__lab.attach());
  // A base do Brasil fica fora dos limites de navegação da carteira do laboratório.
  if (params.livre) await page.evaluate(() => window.__lab.map.setMaxBounds(null).setMinZoom(0));
  const labels = {};
  for (const [name, view] of views) {
    await page.evaluate((to) => {
      window.__lab.jump({ pitch: 0, bearing: 0, ...to });
      return window.__lab.idle();
    }, view);
    await page.waitForTimeout(400); // o aparecimento gradual dos rótulos (150 ms)
    labels[name] = await page.evaluate(() => window.__lab.labels());
    const file = path.join(values.out, `${name}.jpg`);
    if (shoot) await page.screenshot({ path: file, quality: 60, scale: 'css' });
  }
  await page.close();
  return labels;
}

try {
  mkdirSync(values.out, { recursive: true });
  const desktop = await capture(VISTAS, { viewport: { width: 1280, height: 720 } });
  const brasil = [
    ['brasil-z5-de-cima', { center: [-47.5, -22.5], zoom: 5.2 }],
    ['brasil-z9-de-cima', { center: [-46.63, -23.55], zoom: 9 }],
  ];
  await capture(brasil, { viewport: { width: 1280, height: 720 } }, { livre: '1' });
  const phone = { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, hasTouch: true };
  const mobile = await capture(CELULAR, { ...phone, isMobile: true }, { quality: 'leve' });
  // A mesma tela de celular com todos os rótulos, para comparar a quantidade.
  const full = await capture([CELULAR[0]], phone, { quality: 'alto' }, false);
  console.log(
    JSON.stringify(
      { rotulos: { desktop, celular: mobile, celularSemReduzir: full }, erros: errors.slice(0, 6) },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
