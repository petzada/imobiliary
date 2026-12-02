// Prova dos pins no navegador com GPU (E05-04): hover lista↔pin < 50 ms com 2.000 imóveis, grupo
// que aproxima, um único marcador HTML e área só fora do nível exato.
// Uso (com o Worker de tiles e o `serve.mjs` no ar):
//   node packages/map/lab/listings.mjs [--url http://127.0.0.1:8797/] [--n 2000] [--out <pasta>]
/* global window */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:8797/' },
    out: { type: 'string', default: 'packages/map/lab/test-results' },
    n: { type: 'string', default: '2000' },
  },
});
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  channel: 'chromium',
  headless: false,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11'],
});
const p75 = (list) => [...list].sort((a, b) => a - b)[Math.ceil(list.length * 0.75) - 1];
const round = (n) => Math.round(n * 10) / 10;

try {
  const page = await browser.newPage({ viewport: { width: 1536, height: 864 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const url = new URL(values.url);
  url.searchParams.set('n', values.n);
  await page.goto(url.href);
  await page.waitForFunction('window.__mapReady === true', null, { timeout: 60_000 });
  mkdirSync(values.out, { recursive: true });
  const shot = (name) => page.screenshot({ path: path.join(values.out, `${name}.png`) });
  const idle = () => page.evaluate(() => window.__lab.idle());
  const step = (name) => console.error(name);

  step('mapa');
  // O mapa de verdade chega pela extensão de imersão, a única porta pública para ele.
  await page.evaluate(() => window.__lab.attach());
  await idle();
  await shot('imoveis-carteira');
  const markersBefore = await page.locator('.maplibregl-marker').count();

  step('grupo');
  // Grupo: clicar aproxima.
  const cluster = await page.evaluate(() => window.__lab.findCluster());
  const zoomBefore = await page.evaluate(() => window.__lab.map.getZoom());
  await page.mouse.click(cluster.x, cluster.y);
  await page.waitForTimeout(1500);
  await idle();
  const zoomAfter = await page.evaluate(() => window.__lab.map.getZoom());

  step('hover');
  // Zoom alto: pins soltos para medir o hover nos dois sentidos.
  await page.evaluate(() => window.__lab.jump({ zoom: 17, pitch: 55 }));
  await idle();
  const pins = await page.evaluate(() => window.__lab.visiblePins(20));
  const listToPin = [];
  const pinToList = [];
  for (const pin of pins) {
    listToPin.push(await page.evaluate((id) => window.__lab.timeListHover(id), pin.id));
    await page.evaluate(() => window.__lab.set({ hoveredId: null }));
    // Sobre a atribuição não há pin nem mapa sob o cursor.
    await page.mouse.move(1500, 850);
    await page.waitForTimeout(60);
    await page.evaluate(() => window.__lab.armPinHover());
    await page.mouse.move(pin.x, pin.y);
    const elapsed = await page
      .waitForFunction(() => window.__lab.pinHoverMs, null, { timeout: 2000 })
      .then((handle) => handle.jsonValue())
      .catch(() => null);
    if (elapsed != null) pinToList.push(elapsed);
  }
  await page.mouse.move(pins[0].x, pins[0].y);
  await page.waitForTimeout(300);
  await shot('imoveis-hover');

  step('selecao');
  // Seleção por clique: um marcador HTML só.
  await page.mouse.click(pins[0].x, pins[0].y);
  await page.waitForTimeout(500);
  await idle();
  const markersSelected = await page.locator('.maplibregl-marker').count();
  await shot('imoveis-selecionado');

  step('filtro');
  await page.evaluate(() => window.__lab.set({ selectedId: null, hoveredId: null }));
  await page.evaluate(() => window.__lab.jump({ zoom: 13, pitch: 55 }));
  await idle();
  const filter = await page.evaluate(() =>
    window.__lab.timeFilter({ finalidade: 'locacao' }, 'a1'),
  );
  await idle();
  await shot('imoveis-filtro');

  step('area');
  // Imóvel aproximado: área no mapa.
  await page.evaluate(() => window.__lab.select('a1', { zoom: 15 }));
  await idle();
  const areas = await page.evaluate(() => window.__lab.renderedArea());
  await shot('imoveis-aproximado');
  await page.evaluate(() => window.__lab.select('a2', { zoom: 16 }));
  await idle();
  const areasExact = await page.evaluate(() => window.__lab.renderedArea());

  const result = {
    imoveis: Number(values.n),
    marcadoresHtml: { antes: markersBefore, comSelecao: markersSelected },
    grupo: { zoomAntes: round(zoomBefore), zoomDepois: round(zoomAfter) },
    hoverListaPinMs: {
      amostras: listToPin.length,
      p75: round(p75(listToPin)),
      max: round(Math.max(...listToPin)),
    },
    hoverPinListaMs: {
      amostras: pinToList.length,
      p75: round(p75(pinToList)),
      max: round(Math.max(...pinToList)),
    },
    filtroMs: { pinos: round(filter.pinosMs), grupos: round(filter.gruposMs) },
    area: { aproximado: areas, exato: areasExact },
    erros: errors.slice(0, 5),
  };
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
