// Camada customizada three.js no contexto WebGL do MapLibre, ancorada no relevo.
//
// Precisão: os vértices ficam em metros numa cena local (x leste, y norte, z altitude) com origem
// no foco; a translação até o Mercator é multiplicada em float64 na matriz da câmera, então a GPU
// (float32) só vê números pequenos. O Mercator é "canhoto" (y cresce para o sul): o espelho vai na
// matriz da câmera. Num grupo da cena, o three.js inverteria a face da frente e desenharia o avesso.
import * as THREE from 'three';
import { MercatorCoordinate } from 'maplibre-gl';

import { CIRCUNFERENCIA_M, FOCO, SOL } from './config.js';

const CUBO = { lado: 20, altura: 30 };
const SOLO = { lado: 240, divisoes: 60, folga: 0.4 };
const SAIA_M = 10; // a mesma folga que o MapLibre desce nas paredes das extrusões sobre o relevo

const circunferenciaEm = (lat) => CIRCUNFERENCIA_M * Math.cos((lat * Math.PI) / 180);

export function criarCamada({ zNoCentro = true } = {}) {
  const origem = MercatorCoordinate.fromLngLat(FOCO);
  const escala = origem.meterInMercatorCoordinateUnits();
  const local = ([lng, lat]) => {
    const m = MercatorCoordinate.fromLngLat([lng, lat]);
    return [(m.x - origem.x) / escala, -(m.y - origem.y) / escala];
  };
  const geografico = (leste, norte) =>
    new MercatorCoordinate(origem.x + leste * escala, origem.y - norte * escala).toLngLat();

  const camera = new THREE.Camera();
  const cena = new THREE.Scene();

  const [az, el] = [SOL.azimute, SOL.elevacao].map((g) => (g * Math.PI) / 180);
  const sol = new THREE.DirectionalLight(0xfff1dd, 2.4);
  const direcao = new THREE.Vector3(
    Math.sin(az) * Math.cos(el),
    Math.cos(az) * Math.cos(el),
    Math.sin(el),
  );
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  Object.assign(sol.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150 });
  Object.assign(sol.shadow.camera, { near: 20, far: 900 });
  sol.shadow.bias = -0.0004;
  sol.shadow.normalBias = 0.4;
  const ceu = new THREE.HemisphereLight(0xdceaf7, 0xb9ad98, 1.1);
  ceu.position.set(0, 0, 1);
  cena.add(sol, sol.target, ceu);

  const cubo = new THREE.Mesh(
    new THREE.BoxGeometry(CUBO.lado, CUBO.lado, CUBO.altura),
    new THREE.MeshLambertMaterial({ color: 0x2f8f6b }),
  );
  cubo.castShadow = cubo.receiveShadow = true;
  cena.add(cubo);

  // Receptor de sombra: malha que copia o relevo desenhado (a sombra não cai no mapa sozinha).
  const solo = new THREE.Mesh(
    new THREE.PlaneGeometry(SOLO.lado, SOLO.lado, SOLO.divisoes, SOLO.divisoes),
    new THREE.ShadowMaterial({
      opacity: 0.35,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  solo.receiveShadow = true;
  solo.frustumCulled = false;
  cena.add(solo);
  const vertices = solo.geometry.attributes.position;
  const grade = Array.from({ length: vertices.count }, (_, i) =>
    geografico(vertices.getX(i), vertices.getY(i)),
  );

  const marcadores = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.PointsMaterial({
      color: 0x00ffff,
      size: 9,
      sizeAttenuation: false,
      depthTest: false,
    }),
  );
  marcadores.frustumCulled = false;
  marcadores.renderOrder = 10;
  marcadores.visible = false;
  cena.add(marcadores);
  let pontos = [];

  let mapa;
  let renderer;
  let predios = null;
  let sondaAnterior = null;
  const medidas = { reancoragens: 0, soloMs: [], prediosMs: null, prediosQtd: 0, quadros: 0 };

  const elevacao = (lngLat) => mapa.queryTerrainElevation(lngLat) ?? 0;

  function ancorar() {
    const meio = CUBO.lado / 2;
    const cantos = [
      [-meio, -meio],
      [meio, -meio],
      [meio, meio],
      [-meio, meio],
    ].map(([e, n]) => elevacao(geografico(e, n)));
    const base = Math.min(...cantos) + camada.deslocamentoZ;
    cubo.position.set(0, 0, base + CUBO.altura / 2);
    sol.target.position.set(0, 0, base);
    sol.position.copy(direcao).multiplyScalar(400).add(sol.target.position);
    const sonda = [...cantos, elevacao(geografico(60, 60)), elevacao(geografico(-90, -90))];
    if (sondaAnterior && sonda.every((v, i) => Math.abs(v - sondaAnterior[i]) < 0.05)) return;
    sondaAnterior = sonda;
    const inicio = performance.now();
    for (let i = 0; i < vertices.count; i++) {
      vertices.setZ(i, elevacao(grade[i]) + SOLO.folga);
    }
    vertices.needsUpdate = true;
    medidas.reancoragens++;
    medidas.soloMs.push(performance.now() - inicio);
  }

  /** Extrusão simples no thread principal (na imersão real vai para um worker, E06-02). */
  function definirPredios(lista) {
    const inicio = performance.now();
    if (predios) {
      cena.remove(predios);
      predios.geometry.dispose();
    }
    const posicoes = [];
    for (const { aneis, altura } of lista) {
      const [externo, ...furos] = aneis.map((anel) =>
        anel.slice(0, -1).map((p) => new THREE.Vector2(...local(p))),
      );
      if (!externo || externo.length < 3) continue;
      if (THREE.ShapeUtils.isClockWise(externo)) externo.reverse();
      for (const furo of furos) if (!THREE.ShapeUtils.isClockWise(furo)) furo.reverse();
      const centro = externo.reduce((a, p) => a.add(p), new THREE.Vector2());
      centro.divideScalar(externo.length);
      const chao = elevacao(geografico(centro.x, centro.y));
      const topo = chao + altura;
      const todos = [externo, ...furos].flat();
      for (const face of THREE.ShapeUtils.triangulateShape(externo, furos)) {
        const [a, b, c] = face.map((i) => todos[i]);
        // A laje precisa girar no anti-horário (vista de cima), senão é descartada pela GPU.
        const giro = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        for (const v of giro > 0 ? [a, b, c] : [a, c, b]) posicoes.push(v.x, v.y, topo);
      }
      for (const anel of [externo, ...furos]) {
        anel.forEach((a, i) => {
          const b = anel[(i + 1) % anel.length];
          const baixo = chao - SAIA_M;
          posicoes.push(a.x, a.y, baixo, b.x, b.y, baixo, b.x, b.y, topo);
          posicoes.push(a.x, a.y, baixo, b.x, b.y, topo, a.x, a.y, topo);
        });
      }
    }
    const geometria = new THREE.BufferGeometry();
    geometria.setAttribute('position', new THREE.Float32BufferAttribute(posicoes, 3));
    geometria.computeVertexNormals();
    predios = new THREE.Mesh(geometria, new THREE.MeshLambertMaterial({ color: 0xf4efe6 }));
    predios.castShadow = predios.receiveShadow = true;
    cena.add(predios);
    medidas.prediosMs = performance.now() - inicio;
    medidas.prediosQtd = lista.length;
    mapa.triggerRepaint();
  }

  /** Projeta com a matriz do último quadro; `float32` imita a conta da GPU. */
  function projetar(lngLat, altitude, { float32 = false } = {}) {
    const [leste, norte] = local(lngLat);
    const f = float32 ? Math.fround : (v) => v;
    const m = camera.projectionMatrix.elements.map(f);
    const p = [f(leste), f(norte), f(altitude)];
    const linha = (i) =>
      f(f(f(f(m[i] * p[0]) + f(m[i + 4] * p[1])) + f(m[i + 8] * p[2])) + m[i + 12]);
    return paraTela(linha(0), linha(1), linha(3));
  }

  /** O jeito ingênuo (vértice em Mercator absoluto, float32), só para comparação. */
  function projetarSemOrigem(lngLat, altitude) {
    const mercator = MercatorCoordinate.fromLngLat(lngLat);
    const f = Math.fround;
    const m = ultimaMatriz.map(f);
    const z = altitude / circunferenciaEm(mapa.getCenter().lat);
    const p = [f(mercator.x), f(mercator.y), f(z)];
    const linha = (i) =>
      f(f(f(f(m[i] * p[0]) + f(m[i + 4] * p[1])) + f(m[i + 8] * p[2])) + m[i + 12]);
    return paraTela(linha(0), linha(1), linha(3));
  }

  function paraTela(x, y, w) {
    const tela = mapa.getCanvas();
    return {
      x: ((x / w + 1) / 2) * tela.clientWidth,
      y: ((1 - y / w) / 2) * tela.clientHeight,
    };
  }

  let ultimaMatriz;
  const camada = {
    id: 'imersao',
    type: 'custom',
    renderingMode: '3d',
    deslocamentoZ: 0,
    medidas,
    cubo,
    solo,
    marcadores,
    projetar,
    projetarSemOrigem,
    definirPredios,
    definirMarcadores(lista) {
      pontos = lista;
      marcadores.geometry.dispose();
      marcadores.geometry = new THREE.BufferGeometry();
      marcadores.geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(lista.length * 3), 3),
      );
    },
    estatisticas: () => ({ ...renderer.info.render, memoria: { ...renderer.info.memory } }),
    /** Liga/desliga a sombra, para medir o custo dela. */
    /** Topo verde e fundo vermelho: visto de cima, vermelho quer dizer faces ao avesso. */
    testeDeFaces() {
      const cor = (hex) => new THREE.MeshBasicMaterial({ color: hex });
      const lado = cor(0x808080);
      cubo.material = [lado, lado, lado, lado, cor(0x00ff00), cor(0xff0000)];
      mapa.triggerRepaint();
    },
    sombras(ligadas) {
      sol.castShadow = ligadas;
      solo.visible = ligadas;
    },
    onAdd(map, gl) {
      mapa = map;
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.info.autoReset = false;
    },
    render(gl, argumentos) {
      ancorar();
      if (pontos.length) {
        const atributo = marcadores.geometry.attributes.position;
        pontos.forEach((p, i) => {
          const [leste, norte] = local(p);
          atributo.setXYZ(i, leste, norte, elevacao(p));
        });
        atributo.needsUpdate = true;
        marcadores.material.size = 6 * mapa.getPixelRatio();
      }
      ultimaMatriz = Array.from(argumentos.defaultProjectionData.mainMatrix);
      // z: o MapLibre converte metros em Mercator pela latitude do centro da vista, não do ponto.
      const escalaZ = zNoCentro ? 1 / circunferenciaEm(mapa.getCenter().lat) : escala;
      camera.projectionMatrix
        .fromArray(ultimaMatriz)
        .multiply(new THREE.Matrix4().makeTranslation(origem.x, origem.y, 0))
        .multiply(new THREE.Matrix4().makeScale(escala, -escala, escalaZ));
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.resetState();
      renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      renderer.info.reset();
      renderer.render(cena, camera);
      medidas.quadros++;
    },
  };
  return camada;
}
