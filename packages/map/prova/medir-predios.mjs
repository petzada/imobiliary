// §9.4: esconder a extrusão do foco por `feature-state` (opacidade 0 ou altura 0) contra o plano
// alternativo (extrusão desligada em z ≥ 16). Conta pixels que sobram da extrusão (pintada de
// vermelho) e o custo de cada método. Uso: node packages/map/prova/medir-predios.mjs [--tiles url]
/* global window */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { abrirNavegador, abrirPagina, arredondar, endereco, opcoes } from './navegador.mjs';
import { leitor } from './pixels.mjs';

const op = opcoes();
const VISTA = { center: [-46.533, -23.659], zoom: 17.8, pitch: 45, bearing: 0 };
const METODOS = [
  { nome: 'estado-opacidade', predios: 'amostra', foco: 'estado', esconder: 'opacidade' },
  { nome: 'estado-altura', predios: 'amostra', foco: 'estado', esconder: 'altura' },
  { nome: 'plano-alternativo', predios: 'tiles', foco: 'planob', esconder: 'opacidade' },
];

const irPara = (vista) => (window.__prova.mapa.jumpTo(vista), window.__prova.repousar());

async function pintarDeVermelho() {
  const { mapa, repousar, ligarCamada } = window.__prova;
  mapa.setPaintProperty('predios', 'fill-extrusion-color', '#ff0000');
  const camada = await ligarCamada();
  camada.cubo.visible = camada.solo.visible = false;
  await repousar();
}

async function ativar() {
  const { ativarImersao, repousar, tempos, camada } = window.__prova;
  const longas = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => longas.push(e.duration))).observe({
    type: 'longtask',
  });
  const inicio = performance.now();
  const quantos = await ativarImersao();
  await repousar();
  return {
    prediosNoRaio: quantos,
    totalMs: Math.round(performance.now() - inicio),
    featureStateMs: tempos.featureStateMs ?? null,
    malhaMs: Math.round(camada.medidas.prediosMs),
    maiorTarefaMs: Math.round(Math.max(0, ...longas)),
    desenho: camada.estatisticas(),
  };
}

/** Feições dos tiles: há id por prédio? (o build m0 agrupa por altura) */
function inspecionarTiles() {
  const lista = window.__prova.mapa.querySourceFeatures('predios', { sourceLayer: 'building' });
  return {
    feicoes: lista.length,
    comId: lista.filter((f) => f.id != null).length,
    poligonos: lista.reduce(
      (n, f) => n + (f.geometry.type === 'Polygon' ? 1 : f.geometry.coordinates.length),
      0,
    ),
  };
}

const navegador = await abrirNavegador({ headless: true });
mkdirSync(op.saida, { recursive: true });
const relatorio = { data: new Date().toISOString(), vista: VISTA, metodos: [] };
try {
  const lerPixels = await leitor(navegador);
  for (const { nome, ...parametros } of METODOS) {
    const { ctx, pagina, erros } = await abrirPagina(
      navegador,
      endereco(op, { ...parametros, imersao: 'nao', rotulos: '0' }),
    );
    const foto = async (sufixo) =>
      pagina.screenshot({
        path: path.join(op.saida, `${nome}-${sufixo}.jpg`),
        type: 'jpeg',
        quality: 80,
        scale: 'css',
      });
    const vermelhos = async () => lerPixels.contar(await pagina.screenshot(), 'vermelho');

    await pagina.evaluate(irPara, VISTA);
    const tiles = parametros.predios === 'tiles' ? await pagina.evaluate(inspecionarTiles) : null;
    await pagina.evaluate(pintarDeVermelho);
    const antes = await vermelhos();
    await foto('antes');
    const custo = await pagina.evaluate(ativar);
    await foto('com-malha');
    const comMalha = await vermelhos();
    // Sem a malha do three.js por cima, o que resta em vermelho é sobra da extrusão.
    await pagina.evaluate(async () => {
      window.__prova.camada.definirPredios([]);
      await window.__prova.repousar();
    });
    const sobra = await vermelhos();
    await foto('sobra');
    await pagina.evaluate(irPara, { ...VISTA, zoom: 15.9 });
    const abaixoDe16 = await vermelhos();
    relatorio.metodos.push({
      nome,
      pixelsExtrusao: { antes, comMalha, sobraSemMalha: sobra, z15_9: abaixoDe16 },
      sobraPct: arredondar((100 * sobra) / antes, 3),
      custo,
      tiles,
      erros,
    });
    await ctx.close();
  }
} finally {
  await navegador.close();
}
writeFileSync(path.join(op.saida, 'predios.json'), `${JSON.stringify(relatorio, null, 2)}\n`);
console.log(JSON.stringify(relatorio, null, 1));
