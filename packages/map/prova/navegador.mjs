// Playwright (o do pacote de testes) com GPU real, como o laboratório, e utilidades da prova.
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import os from 'node:os';
import { setTimeout as esperar } from 'node:timers/promises';

const exigir = createRequire(new URL('../../../tests/package.json', import.meta.url));
export const { chromium } = exigir('playwright');

export const opcoes = (extras = {}) =>
  parseArgs({
    options: {
      pagina: { type: 'string', default: 'http://127.0.0.1:8796/' },
      tiles: { type: 'string', default: 'http://127.0.0.1:8788' },
      saida: { type: 'string', default: 'packages/map/prova/test-results' },
      ...extras,
    },
  }).values;

export const abrirNavegador = ({ headless = false, extras = [] } = {}) =>
  chromium.launch({
    channel: 'chromium',
    headless,
    args: [
      '--ignore-gpu-blocklist',
      '--enable-gpu',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--use-angle=d3d11',
      ...extras,
    ],
  });

export const endereco = (op, parametros = {}) =>
  `${op.pagina}?${new URLSearchParams({ tiles: op.tiles, ...parametros })}`;

export async function abrirPagina(navegador, url, contexto = {}) {
  const ctx = await navegador.newContext({
    viewport: { width: 1536, height: 864 },
    deviceScaleFactor: 1.25,
    ...contexto,
  });
  const pagina = await ctx.newPage();
  const erros = [];
  pagina.on('pageerror', (e) => erros.push(e.message));
  pagina.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  await pagina.goto(url);
  await pagina.waitForFunction('window.__provaPronta === true', null, { timeout: 60_000 });
  return { ctx, pagina, erros };
}

export async function cargaCpu(ms = 1000) {
  const ler = () =>
    os
      .cpus()
      .reduce(
        ([ocioso, total], c) => [
          ocioso + c.times.idle,
          total + Object.values(c.times).reduce((a, b) => a + b, 0),
        ],
        [0, 0],
      );
  const [o1, t1] = ler();
  await esperar(ms);
  const [o2, t2] = ler();
  return Math.round(100 * (1 - (o2 - o1) / (t2 - t1)));
}

export const mediana = (lista) => {
  const ordenada = [...lista].sort((a, b) => a - b);
  const meio = Math.floor(ordenada.length / 2);
  return ordenada.length % 2 ? ordenada[meio] : (ordenada[meio - 1] + ordenada[meio]) / 2;
};

export const arredondar = (v, casas = 2) => Math.round(v * 10 ** casas) / 10 ** casas;
