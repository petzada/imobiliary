// Prova da câmera no navegador com GPU (E05-05): link direto sem animação de entrada, voo até o
// imóvel fora da ficha, limites, relevo, giro e corte com `prefers-reduced-motion`.
// Uso (com o Worker de tiles e o `serve.mjs` no ar):
//   node packages/map/lab/camera.mjs [--url http://127.0.0.1:8797/] [--out <pasta>]
/* global window */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:8797/' },
    out: { type: 'string', default: 'packages/map/lab/test-results' },
  },
});
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  channel: 'chromium',
  headless: false,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11'],
});
const errors = [];

async function open(params, context = {}) {
  const page = await browser.newPage({ viewport: { width: 1536, height: 864 }, ...context });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const url = new URL(values.url);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  await page.goto(url.href);
  await page.waitForFunction('window.__mapReady === true', null, { timeout: 60_000 });
  await page.evaluate(() => window.__lab.attach());
  return page;
}
const state = (page) => page.evaluate(() => window.__lab.camera());
const settle = async (page, ms = 3500) => {
  await page.waitForTimeout(ms);
  await page.evaluate(() => window.__lab.idle());
};

try {
  mkdirSync(values.out, { recursive: true });
  const shot = (page, name) => page.screenshot({ path: path.join(values.out, `${name}.png`) });

  // Link direto: a primeira câmera já é a do imóvel, sem voo.
  const deep = await open({ imovel: 'a2', ficha: '400' });
  const cameras = await deep.evaluate(() =>
    window.__lab.events.filter(([type]) => type === 'camera').map(([, camera]) => camera),
  );
  const entry = await state(deep);
  const target = await deep.evaluate(() => window.__lab.screenPoint('a2'));
  await shot(deep, 'camera-link-direto');

  // Voo até outro imóvel: duração e posição do alvo fora da ficha.
  await deep.evaluate(() => window.__lab.armFlight());
  await deep.evaluate(() => window.__lab.set({ selectedId: 'h4' }));
  await settle(deep);
  const flight = await deep.evaluate(() => window.__lab.flight());
  const flown = await deep.evaluate(() => window.__lab.screenPoint('h4'));
  const house = await state(deep);
  await shot(deep, 'camera-voo-casa');

  // Girar em volta: o alvo fica parado enquanto o rumo muda.
  await deep.evaluate(() => window.__lab.ref.current.orbit());
  await deep.waitForTimeout(2000);
  const turning = await state(deep);
  const around = await deep.evaluate(() => window.__lab.screenPoint('h4'));
  await deep.evaluate(() => window.__lab.ref.current.orbit());
  await deep.waitForTimeout(300);
  const stopped = await state(deep);
  await deep.waitForTimeout(500);
  const still = await state(deep);

  // Enquadrar a carteira.
  await deep.evaluate(() => {
    window.__lab.set({ selectedId: null });
    window.__lab.ref.current.fitPortfolio();
  });
  await settle(deep);
  const outsideFit = await deep.evaluate(() => window.__lab.outOfView());
  await shot(deep, 'camera-carteira');

  // Limites: pedir um ponto longe e afastar tudo.
  const limits = await deep.evaluate(() => window.__lab.tryEscape());

  // Relevo: câmera baixa e inclinada em encostas; ela nunca fica abaixo do chão.
  const clearance = await deep.evaluate(() => window.__lab.clearance());

  // Movimento reduzido: o voo vira corte.
  const calm = await open({}, { reducedMotion: 'reduce' });
  await calm.evaluate(() => window.__lab.armFlight());
  await calm.evaluate(() => window.__lab.set({ selectedId: 'a2' }));
  await settle(calm, 1000);
  const cut = await calm.evaluate(() => window.__lab.flight());

  const round = (n) => Math.round(n * 100) / 100;
  console.log(
    JSON.stringify(
      {
        linkDireto: {
          eventosDeCameraAntesDoPronto: cameras.length,
          zoom: round(entry.zoom),
          inclinacao: round(entry.inclinacao),
          alvoNaTela: target,
          movendo: entry.movendo,
        },
        voo: { ...flight, zoom: round(house.zoom), alvoNaTela: flown },
        giro: {
          rumoAntes: round(house.rumo),
          rumoGirando: round(turning.rumo),
          alvoGirando: around,
          paradoDepois: Math.abs(still.rumo - stopped.rumo) < 0.01,
        },
        enquadramentoForaDaTela: outsideFit,
        limites: limits,
        folgaSobreORelevoM: clearance,
        movimentoReduzido: cut,
        erros: errors.slice(0, 6),
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
