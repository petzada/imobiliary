// Página da prova técnica do mapa (E05-01). Não é código de produção.
//
// Parâmetros: perfil=alto|leve  imersao=nao|cubo  foco=estado|planob  esconder=opacidade|altura
//             predios=tiles|amostra|nao  terreno=0  rotulos=0  tiles=<url>  z=ponto  fonte=xyz
/* global window, document, location, matchMedia, devicePixelRatio */
import 'maplibre-gl/dist/maplibre-gl.css';

import { CAMERA, FOCO, RAIO_FOCO_M, TILES } from './config.js';
import { estilo } from './estilo.js';

const q = new URLSearchParams(location.search);
// Escolha por capacidade de entrada, nunca por user-agent (E05-08).
const leve =
  q.get('perfil') === 'leve' ||
  (q.get('perfil') !== 'alto' && matchMedia('(pointer: coarse)').matches);
const opcoes = {
  tiles: q.get('tiles') ?? TILES,
  leve,
  terreno: q.get('terreno') !== '0',
  predios: q.get('predios') ?? 'tiles',
  rotulos: q.get('rotulos') !== '0',
  fonte: q.get('fonte') ?? 'pmtiles',
};
const imersao = leve ? 'nao' : (q.get('imersao') ?? 'cubo');
const metodo = q.get('foco') ?? 'estado';
const esconder = q.get('esconder') ?? 'opacidade';
const tempos = {};
const marcar = (nome) => (tempos[nome] ??= Math.round(performance.now()));

const emFoco = ['boolean', ['feature-state', 'foco'], false];

function distanciaM([lng, lat]) {
  const porGrau = 111320;
  return Math.hypot(
    (lng - FOCO[0]) * porGrau * Math.cos((FOCO[1] * Math.PI) / 180),
    (lat - FOCO[1]) * porGrau,
  );
}

const poligonos = (geometria) =>
  geometria.type === 'Polygon' ? [geometria.coordinates] : geometria.coordinates;

async function iniciar() {
  // Carga tardia: o MapLibre só é baixado depois do HTML.
  const [maplibre, { Protocol }, { default: urlWorker }] = await Promise.all([
    import('maplibre-gl'),
    import('pmtiles'),
    import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
  ]);
  marcar('biblioteca');
  maplibre.setWorkerUrl(urlWorker);
  maplibre.addProtocol('pmtiles', new Protocol().tile);

  const cobertura = await (await fetch(`${opcoes.tiles}/coverage.json`)).json();
  const { arquivos } = cobertura.municipios.find((m) => m.codigoIbge === '3547809');

  const mapa = new maplibre.Map({
    container: 'mapa',
    style: estilo({ ...opcoes, arquivos }),
    ...CAMERA,
    maxPitch: leve ? 60 : 75,
    pixelRatio: leve ? Math.min(devicePixelRatio, 2) : devicePixelRatio,
    canvasContextAttributes: { antialias: !leve },
    attributionControl: { customAttribution: cobertura.atribuicoes },
    fadeDuration: 150,
  });
  const erros = [];
  mapa.on('error', (e) => erros.push(String(e.error?.message ?? e.error)));

  let camada = null;
  async function ligarCamada() {
    if (camada) return camada;
    const { criarCamada } = await import('./camada.js');
    camada = criarCamada({ zNoCentro: q.get('z') !== 'ponto' });
    mapa.addLayer(camada, mapa.getLayer('rua-nome') ? 'rua-nome' : undefined);
    prova.camada = camada;
    return camada;
  }

  const proximo = (evento) => new Promise((ok) => mapa.once(evento, ok));
  const repousar = async () => {
    const fim = proximo('idle');
    mapa.triggerRepaint();
    await fim;
  };

  let amostra = null;
  async function carregarAmostra() {
    amostra ??= await (await fetch('./amostra.geojson')).json();
    return amostra;
  }

  /** §9.4: os prédios do raio recebem `feature-state { foco }` e a extrusão deles some. */
  async function focoPorEstado() {
    const dados = await carregarAmostra();
    if (!mapa.getSource('amostra')) mapa.addSource('amostra', { type: 'geojson', data: dados });
    if (mapa.getLayer('predios') && mapa.getLayer('predios').source !== 'amostra') {
      mapa.removeLayer('predios');
    }
    if (!mapa.getLayer('predios')) {
      mapa.addLayer(
        {
          id: 'predios',
          type: 'fill-extrusion',
          source: 'amostra',
          minzoom: 14,
          paint: { 'fill-extrusion-color': '#f7f4ee', 'fill-extrusion-height': ['get', 'altura'] },
        },
        mapa.getLayer('imersao') ? 'imersao' : undefined,
      );
    }
    if (esconder === 'altura') {
      mapa.setPaintProperty('predios', 'fill-extrusion-height', [
        'case',
        emFoco,
        0,
        ['get', 'altura'],
      ]);
    } else {
      mapa.setPaintProperty('predios', 'fill-extrusion-opacity', ['case', emFoco, 0, 1]);
    }
    await repousar();
    const noRaio = dados.features.filter(
      (f) => distanciaM(f.geometry.coordinates[0][0]) <= RAIO_FOCO_M,
    );
    const inicio = performance.now();
    for (const f of noRaio) mapa.setFeatureState({ source: 'amostra', id: f.id }, { foco: true });
    tempos.featureStateMs = Math.round((performance.now() - inicio) * 10) / 10;
    return noRaio.map((f) => ({ aneis: f.geometry.coordinates, altura: f.properties.altura }));
  }

  /** Plano alternativo: extrusão inteira desligada em z ≥ 16; os prédios vêm só do three.js. */
  async function focoSemExtrusao() {
    // Sem outra camada na fonte, o MapLibre descarta os tiles e `querySourceFeatures` volta vazio.
    if (!mapa.getLayer('predios-dados')) {
      mapa.addLayer(
        {
          id: 'predios-dados',
          type: 'fill',
          source: 'predios',
          'source-layer': 'building',
          paint: { 'fill-opacity': 0 },
        },
        'predios',
      );
    }
    mapa.setLayerZoomRange('predios', leve ? 15 : 14, 16);
    await repousar();
    const lista = [];
    for (const f of mapa.querySourceFeatures('predios', { sourceLayer: 'building' })) {
      for (const aneis of poligonos(f.geometry)) {
        if (distanciaM(aneis[0][0]) <= RAIO_FOCO_M) {
          lista.push({ aneis, altura: f.properties.render_height ?? 6 });
        }
      }
    }
    return lista;
  }

  async function ativarImersao(modo = metodo) {
    const c = await ligarCamada();
    const lista = await (modo === 'planob' ? focoSemExtrusao() : focoPorEstado());
    c.definirPredios(lista);
    await proximo('render');
    return lista.length;
  }

  const prova = {
    mapa,
    maplibre,
    tempos,
    erros,
    opcoes,
    camada: null,
    ligarCamada,
    ativarImersao,
    carregarAmostra,
    repousar,
    distanciaM,
  };
  window.__prova = prova;

  document.querySelector('[data-lab="foco"]').addEventListener('click', async () => {
    // Um gesto ainda em curso cancelaria o voo (e o `moveend` dele chegaria antes da hora).
    mapa.stop();
    const chegada = proximo('moveend');
    mapa.flyTo({ center: FOCO, zoom: 17, pitch: 60, bearing: 30, duration: 800 });
    await chegada;
    if (leve) return; // celular não tem imersão (D8)
    await ativarImersao();
    await repousar();
    marcar('imersao');
    window.__immersionReady = true;
  });

  mapa.once('load', () => marcar('load'));
  // "Interativo" = primeiro repouso: todos os tiles da vista (vetor, relevo e prédios) desenhados.
  // É mais exigente que o `load` e que o primeiro gesto aceito.
  mapa.once('idle', async () => {
    marcar('idle');
    window.__mapReady = true;
    if (imersao === 'cubo') {
      await ligarCamada();
      await proximo('render');
      marcar('cubo');
    }
    window.__provaPronta = true;
  });
}

iniciar();
