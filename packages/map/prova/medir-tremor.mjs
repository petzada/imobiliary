// Erro, em pixels do aparelho, entre o que o MapLibre desenha (camada `circle` sobre o relevo) e o
// que o three.js desenha (pontos) nas mesmas coordenadas; e a conta equivalente quadro a quadro.
// Uso: node packages/map/prova/medir-tremor.mjs [--z centro|ponto] [--tiles url]
/* global window */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { abrirNavegador, abrirPagina, arredondar, endereco, opcoes } from './navegador.mjs';
import { leitor } from './pixels.mjs';

const op = opcoes({ z: { type: 'string', default: 'centro' } });
const DPR = 1.25;
const ZOOMS = [14, 15, 16, 17, 18, 19];
const PITCHES = [0, 45, 60, 70];
const BEARINGS = [0, 135, 250];
const JANELA = 9; // raio (px do aparelho) da busca de cada marca

const resumo = (lista) => {
  const o = [...lista].sort((a, b) => a - b);
  const p = (q) => arredondar(o[Math.min(o.length - 1, Math.floor((q / 100) * o.length))], 3);
  return { n: o.length, mediana: p(50), p95: p(95), max: p(100) };
};

/** Escolhe o foco e a encosta mais íngreme num raio de ~1 km e monta 9 âncoras em cada um. */
function escolherLocais() {
  const { mapa } = window.__prova;
  const centro = [-46.533, -23.659];
  const grau = 1 / 111320;
  const alt = (e, n) =>
    mapa.queryTerrainElevation([centro[0] + e * grau * 1.091, centro[1] + n * grau]);
  let encosta = { desnivel: 0 };
  for (let e = -700; e <= 700; e += 70) {
    for (let n = -700; n <= 700; n += 70) {
      const v = [
        alt(e - 60, n - 60),
        alt(e + 60, n - 60),
        alt(e - 60, n + 60),
        alt(e + 60, n + 60),
      ];
      const desnivel = Math.max(...v) - Math.min(...v);
      if (desnivel > encosta.desnivel) encosta = { desnivel, e, n };
    }
  }
  return [
    { nome: 'foco', e: 0, n: 0 },
    { nome: 'encosta', e: encosta.e, n: encosta.n },
  ].map(({ nome, e, n }) => {
    const pontos = [];
    for (const i of [-1, 0, 1]) {
      for (const j of [-1, 0, 1]) {
        pontos.push([centro[0] + (e + 45 * i) * grau * 1.091, centro[1] + (n + 45 * j) * grau]);
      }
    }
    const alturas = pontos.map((p) => mapa.queryTerrainElevation(p));
    return {
      nome,
      centro: pontos[4],
      pontos,
      desnivelM: Math.round((Math.max(...alturas) - Math.min(...alturas)) * 10) / 10,
    };
  });
}

function preparar(pontos) {
  const { mapa, camada } = window.__prova;
  const dados = {
    type: 'FeatureCollection',
    features: pontos.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: p } })),
  };
  if (mapa.getSource('ancoras')) mapa.getSource('ancoras').setData(dados);
  else {
    mapa.addSource('ancoras', { type: 'geojson', data: dados });
    mapa.addLayer({
      id: 'ancoras',
      type: 'circle',
      source: 'ancoras',
      paint: {
        'circle-radius': 3,
        'circle-color': '#ff00ff',
        'circle-pitch-alignment': 'viewport',
        'circle-pitch-scale': 'viewport',
        'circle-opacity-transition': { duration: 0 },
      },
    });
  }
  camada.definirMarcadores(pontos);
}

/** Mostra só uma das duas marcas e espera o mapa repousar. */
async function mostrar(quem) {
  const { mapa, camada, repousar } = window.__prova;
  mapa.setPaintProperty('ancoras', 'circle-opacity', quem === 'maplibre' ? 1 : 0);
  camada.marcadores.visible = quem === 'three';
  camada.cubo.visible = camada.solo.visible = quem === 'cena';
  await repousar();
}

function numerico(pontos) {
  const { mapa, camada } = window.__prova;
  return pontos.map((p) => {
    const alt = mapa.queryTerrainElevation(p);
    const ml = mapa.project(p);
    const dist = (a) => Math.hypot(a.x - ml.x, a.y - ml.y) * mapa.getPixelRatio();
    return {
      ml: { x: ml.x, y: ml.y },
      duplo: dist(camada.projetar(p, alt)),
      float32: dist(camada.projetar(p, alt, { float32: true })),
      semOrigem: dist(camada.projetarSemOrigem(p, alt)),
    };
  });
}

async function paresDeCaptura(pagina, lerPixels, pontos) {
  const num = await pagina.evaluate(numerico, pontos);
  const alvo = num.map(({ ml }) => ({ x: ml.x * DPR, y: ml.y * DPR }));
  const capturar = async (quem) => {
    await pagina.evaluate(mostrar, quem);
    return pagina.screenshot();
  };
  const a = await lerPixels.centros(await capturar('maplibre'), 'magenta', alvo, JANELA);
  const b = await lerPixels.centros(await capturar('three'), 'ciano', alvo, JANELA);
  // Em zoom baixo e muito inclinado as marcas se encostam e uma entra na janela da outra: fora.
  const isolado = (p) =>
    alvo.every((o) => o === p || Math.hypot(o.x - p.x, o.y - p.y) >= 2 * JANELA);
  const pares = a.map((m, i) =>
    m && b[i] && isolado(alvo[i])
      ? { dx: b[i].x - m.x, dy: b[i].y - m.y, erro: Math.hypot(b[i].x - m.x, b[i].y - m.y) }
      : null,
  );
  return { num, pares };
}

/** Erro quadro a quadro durante uma animação contínua de zoom, giro e inclinação. */
async function animar({ pontos, centro }) {
  const { mapa, camada, repousar } = window.__prova;
  mapa.jumpTo({ center: centro, zoom: 16, pitch: 40, bearing: 0 });
  await repousar();
  const quadros = [];
  const anotar = () => {
    const erros = { duplo: 0, float32: 0, semOrigem: 0 };
    for (const p of pontos) {
      const alt = mapa.queryTerrainElevation(p);
      const ml = mapa.project(p);
      for (const [nome, t] of [
        ['duplo', camada.projetar(p, alt)],
        ['float32', camada.projetar(p, alt, { float32: true })],
        ['semOrigem', camada.projetarSemOrigem(p, alt)],
      ]) {
        erros[nome] = Math.max(
          erros[nome],
          Math.hypot(t.x - ml.x, t.y - ml.y) * mapa.getPixelRatio(),
        );
      }
    }
    quadros.push({ ...erros, zoom: mapa.getZoom(), altCentro: mapa.queryTerrainElevation(centro) });
  };
  mapa.on('render', anotar);
  const fim = new Promise((ok) => mapa.once('moveend', ok));
  mapa.easeTo({
    zoom: 18.5,
    pitch: 70,
    bearing: 170,
    duration: 6000,
    easing: (t) => t,
    essential: true,
  });
  await fim;
  await repousar();
  mapa.off('render', anotar);
  return quadros;
}

const navegador = await abrirNavegador({ headless: true });
mkdirSync(op.saida, { recursive: true });
try {
  const lerPixels = await leitor(navegador);
  const { pagina, erros } = await abrirPagina(
    navegador,
    endereco(op, { predios: 'nao', rotulos: '0', z: op.z }),
  );
  await pagina.evaluate(() => window.__prova.repousar());
  const locais = await pagina.evaluate(escolherLocais);
  const relatorio = { data: new Date().toISOString(), z: op.z, dpr: DPR, locais: [] };

  for (const local of locais) {
    await pagina.evaluate(preparar, local.pontos);
    const vistas = [];
    for (const zoom of ZOOMS) {
      for (const pitch of PITCHES) {
        for (const bearing of BEARINGS) {
          await pagina.evaluate((c) => (window.__prova.mapa.jumpTo(c), window.__prova.repousar()), {
            center: local.centro,
            zoom,
            pitch,
            bearing,
          });
          const { num, pares } = await paresDeCaptura(pagina, lerPixels, local.pontos);
          vistas.push({ zoom, pitch, bearing, num, pares: pares.filter(Boolean) });
        }
      }
      console.error(`${local.nome}: zoom ${zoom} pronto`);
    }
    const porZoom = ZOOMS.map((zoom) => {
      const v = vistas.filter((x) => x.zoom === zoom);
      const pares = v.flatMap((x) => x.pares);
      const num = v.flatMap((x) => x.num);
      return {
        zoom,
        pixel: resumo(pares.map((p) => p.erro)),
        numericoDuplo: resumo(num.map((n) => n.duplo)).max,
        numericoFloat32: resumo(num.map((n) => n.float32)).max,
        semOrigemLocal: resumo(num.map((n) => n.semOrigem)).max,
      };
    });
    const todos = vistas.flatMap((v) => v.pares);

    // Tremor: 40 passos minúsculos de câmera; o que importa é a variação do deslocamento.
    const passos = [];
    for (let i = 0; i < 40; i++) {
      await pagina.evaluate((c) => (window.__prova.mapa.jumpTo(c), window.__prova.repousar()), {
        center: local.centro,
        zoom: 18 + i * 0.002,
        pitch: 60,
        bearing: 20 + i * 0.05,
      });
      passos.push((await paresDeCaptura(pagina, lerPixels, local.pontos)).pares);
    }
    const saltos = passos
      .slice(1)
      .flatMap((atual, i) =>
        atual
          .map((p, j) =>
            p && passos[i][j] ? Math.hypot(p.dx - passos[i][j].dx, p.dy - passos[i][j].dy) : null,
          )
          .filter((v) => v != null),
      );

    await pagina.evaluate(mostrar, 'nenhuma');
    const quadros = await pagina.evaluate(animar, local);
    const maximo = (k) => arredondar(Math.max(...quadros.map((q) => q[k])), 4);
    relatorio.locais.push({
      nome: local.nome,
      desnivelM: local.desnivelM,
      pixelGeral: resumo(todos.map((p) => p.erro)),
      porZoom,
      tremorEntreQuadrosPx: resumo(saltos),
      animacao: {
        quadros: quadros.length,
        duploMaxPx: maximo('duplo'),
        float32MaxPx: maximo('float32'),
        semOrigemMaxPx: maximo('semOrigem'),
        altitudeCentroMinM: arredondar(Math.min(...quadros.map((q) => q.altCentro))),
        altitudeCentroMaxM: arredondar(Math.max(...quadros.map((q) => q.altCentro))),
      },
    });

    // Capturas com as duas marcas e o cubo com sombra.
    for (const [zoom, pitch, bearing] of [
      [15, 60, 0],
      [17, 70, 135],
      [19, 60, 250],
    ]) {
      if (local.nome !== 'foco') break;
      await pagina.evaluate((c) => (window.__prova.mapa.jumpTo(c), window.__prova.repousar()), {
        center: local.centro,
        zoom,
        pitch,
        bearing,
      });
      await pagina.evaluate(async () => {
        const { mapa, camada, repousar } = window.__prova;
        mapa.setPaintProperty('ancoras', 'circle-opacity', 1);
        camada.marcadores.visible = camada.cubo.visible = camada.solo.visible = true;
        await repousar();
      });
      await pagina.screenshot({
        path: path.join(op.saida, `ancoras-z${zoom}-p${pitch}.jpg`),
        type: 'jpeg',
        quality: 80,
        scale: 'css',
      });
    }
  }

  // Altitude do mesmo ponto conforme o zoom (o relevo desenhado muda com o nível do MDT).
  await pagina.evaluate(mostrar, 'nenhuma');
  relatorio.altitudePorZoom = [];
  for (const zoom of [12, 13, 14, 15, 16, 17, 18, 19]) {
    relatorio.altitudePorZoom.push(
      await pagina.evaluate(
        async ([z, pontos]) => {
          const { mapa, repousar } = window.__prova;
          mapa.jumpTo({ center: pontos[0], zoom: z, pitch: 45, bearing: 0 });
          await repousar();
          return {
            zoom: z,
            metros: pontos.map((p) => Math.round(mapa.queryTerrainElevation(p) * 100) / 100),
          };
        },
        [zoom, locais.map((l) => l.centro)],
      ),
    );
  }

  // Oclusão: o cubo 60 m abaixo do chão precisa sumir atrás do relevo.
  await pagina.evaluate(async (centro) => {
    const { mapa, camada, repousar } = window.__prova;
    mapa.jumpTo({ center: centro, zoom: 17, pitch: 60, bearing: 0 });
    camada.cubo.visible = true;
    camada.cubo.material.color.set(0x000000);
    camada.cubo.material.emissive.set(0x00ff00);
    await repousar();
  }, locais[0].centro);
  const noChao = await lerPixels.contar(await pagina.screenshot(), 'verde');
  await pagina.evaluate(async () => {
    window.__prova.camada.deslocamentoZ = -60;
    await window.__prova.repousar();
  });
  relatorio.oclusaoPeloRelevo = {
    pixelsNoChao: noChao,
    pixelsEnterrado60m: await lerPixels.contar(await pagina.screenshot(), 'verde'),
  };

  // Faces: visto de cima, o cubo mostra o topo (verde), nunca o fundo (vermelho).
  await pagina.evaluate(async () => {
    const { camada, repousar } = window.__prova;
    camada.deslocamentoZ = 0;
    window.__prova.mapa.jumpTo({ zoom: 18, pitch: 0, bearing: 0 });
    camada.testeDeFaces();
    await repousar();
  });
  const deCima = await pagina.screenshot();
  relatorio.faces = {
    topoVerdePx: await lerPixels.contar(deCima, 'verde'),
    fundoVermelhoPx: await lerPixels.contar(deCima, 'vermelho'),
  };

  // Escala vertical: com o centro da vista a ~3 km do ponto, a latitude do centro (a que o
  // MapLibre usa) contra a latitude da origem da cena.
  relatorio.escalaVerticalPx = {};
  for (const z of ['centro', 'ponto']) {
    const outra = await abrirPagina(navegador, endereco(op, { predios: 'nao', rotulos: '0', z }));
    await outra.pagina.evaluate((c) => (window.__prova.mapa.jumpTo(c), window.__prova.repousar()), {
      center: [-46.533, -23.632],
      zoom: 14.5,
      pitch: 60,
      bearing: 180,
    });
    const num = await outra.pagina.evaluate(numerico, locais[0].pontos);
    relatorio.escalaVerticalPx[z] = arredondar(Math.max(...num.map((n) => n.duplo)), 4);
    await outra.ctx.close();
  }

  const medidas = await pagina.evaluate(() => window.__prova.camada.medidas);
  relatorio.solo = {
    reconstrucoes: medidas.reancoragens,
    msMax: arredondar(Math.max(...medidas.soloMs), 1),
  };
  relatorio.erros = erros;
  const arquivo = path.join(op.saida, `tremor-${op.z}.json`);
  writeFileSync(arquivo, `${JSON.stringify(relatorio, null, 2)}\n`);
  console.log(JSON.stringify(relatorio, null, 1));
} finally {
  await navegador.close();
}
