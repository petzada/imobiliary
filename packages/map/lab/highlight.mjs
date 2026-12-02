// Prova do destaque no navegador com GPU (E05-06): nos 8 imóveis de demonstração, só os de nível
// exato têm o prédio azul na altura dos pavimentos; clique no prédio abre o imóvel; sem prédio,
// o lote. Navegador sem janela. Uso (com o Worker de tiles e o `serve.mjs` no ar):
//   node packages/map/lab/highlight.mjs [--url http://127.0.0.1:8797/] [--out <pasta>]
/* global window */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:8797/' },
    out: { type: 'string', default: 'docs/revisoes/capturas/E05-06' },
  },
});
/** Pavimentos × 3,1 m dos dois exatos; os outros seis não têm destaque. */
const EXACT = { a2: 37.2, h4: 6.2 };
const IDS = ['a2', 'a1', 'a3', 'a4', 'h1', 'h2', 'h3', 'h4'];
const VIEW = { zoom: 17.3, pitch: 55, bearing: -20 };

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  channel: 'chromium',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11'],
});
const errors = [];

async function open(params = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const url = new URL(values.url);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  await page.goto(url.href);
  await page.waitForFunction('window.__mapReady === true', null, { timeout: 60_000 });
  await page.evaluate(() => window.__lab.attach());
  return page;
}
const settle = async (page) => {
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__lab.idle());
  await page.waitForTimeout(300);
};
const select = async (page, id, view = VIEW) => {
  await page.evaluate(([to, camera]) => window.__lab.select(to, camera), [id, view]);
  await settle(page);
};
const highlighted = (page) => page.evaluate(() => window.__lab.highlightedBuildings());
const shot = (page, name) =>
  page.screenshot({ path: path.join(values.out, `${name}.jpg`), quality: 60, scale: 'css' });

try {
  mkdirSync(values.out, { recursive: true });
  const page = await open();
  const imoveis = {};
  const buildingOf = {};
  for (const id of IDS) {
    await select(page, id);
    const found = await highlighted(page);
    const chosen = found.filter((building) => building.selecionado);
    const lots = await page.evaluate(() => window.__lab.renderedLots());
    imoveis[id] = {
      destaqueDoSelecionado: chosen,
      outrosNaTela: found.length - chosen.length,
      lots,
    };
    assert.equal(chosen.length, id in EXACT ? 1 : 0, `${id}: prédios selecionados`);
    assert.equal(lots, 0, `${id}: lote`);
    if (id in EXACT) {
      assert.equal(chosen[0].altura, EXACT[id], `${id}: altura`);
      buildingOf[id] = chosen[0].id;
    }
    if (['a2', 'h4', 'a1'].includes(id)) await shot(page, `destaque-${id}`);
  }

  // Numa vista que pega a vizinhança inteira, só os dois prédios dos exatos estão destacados.
  await page.evaluate(() => window.__lab.set({ selectedId: null }));
  await page.evaluate(() =>
    window.__lab.jump({ center: [-46.533, -23.66], zoom: 14, pitch: 0, bearing: 0 }),
  );
  await settle(page);
  const wide = await highlighted(page);
  assert.deepEqual(
    wide.map((building) => building.id).sort(),
    Object.values(buildingOf).sort(),
    'destacados na carteira inteira',
  );

  // Clique no prédio destacado, acima do pino, abre o imóvel (RF-22), até perto do telhado.
  const clicks = [];
  for (const up of [25, 45, 65]) {
    await page.evaluate((view) => {
      window.__lab.set({ selectedId: null });
      window.__lab.jump({ center: [-46.536006, -23.650547], ...view });
    }, VIEW);
    await settle(page);
    const pin = await page.evaluate(() => window.__lab.screenPoint('a2'));
    await page.mouse.click(pin.x, pin.y - up);
    await settle(page);
    const chosen = (await highlighted(page)).filter((building) => building.selecionado);
    clicks.push({ pxAcimaDoPino: up, abriu: chosen.map((building) => building.id) });
    assert.deepEqual(
      chosen.map((building) => building.id),
      [buildingOf.a2],
      `clique ${up} px acima do pino`,
    );
  }

  // Trocar de perfil reaplica o estilo sem perder o destaque.
  await select(page, 'a2');
  await page.evaluate(() => window.__lab.ref.current.setQuality('leve'));
  await settle(page);
  const light = await highlighted(page);
  const outlines = await page.evaluate(
    () =>
      window.__lab.map.queryRenderedFeatures({
        layers: window.__lab.map.getLayersOrder().filter((id) => id.startsWith('contorno.')),
      }).length,
  );
  assert.equal(light.filter((building) => building.selecionado).length, 1, 'perfil leve');
  assert.ok(outlines > 0, 'contorno no perfil leve');

  // Como no seed (ref que não é do Overture): lote no ponto, nenhum prédio.
  const bare = await open({ semPredio: '1' });
  await select(bare, 'h4', { zoom: 18, pitch: 45, bearing: 0 });
  const seed = {
    predios: (await highlighted(bare)).length,
    lotes: await bare.evaluate(() => window.__lab.renderedLots()),
  };
  assert.equal(seed.predios, 0);
  assert.ok(seed.lotes >= 1);
  await shot(bare, 'lote-sem-predio-h4');

  console.log(
    JSON.stringify(
      { imoveis, carteira: wide, cliqueNoPredio: clicks, contornos: outlines, semPredio: seed },
      null,
      2,
    ),
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
