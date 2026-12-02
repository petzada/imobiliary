#!/usr/bin/env node
// Roteiro do laboratório (E20-04): abrir vitrine, navegar, abrir ficha, foco com imersão.
// Uso: node medir.mjs <url> [opções]. Ver docs/revisoes/laboratorio/README.md.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import {
  PERFIS,
  REDES,
  avaliar,
  consolidar,
  gpuPorSoftware,
  linhaCsv,
  mb,
  resumir,
  urlLimpa,
  veredito,
} from './lib.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

export const OPCOES = {
  perfil: { type: 'string', default: 'ambos' }, // notebook | android | ambos
  execucoes: { type: 'string', default: '3' },
  duracao: { type: 'string', default: '60' }, // segundos navegando
  'duracao-foco': { type: 'string', default: '20' },
  ficha: { type: 'string' }, // URL da ficha
  foco: { type: 'string', default: '[data-lab="foco"]' }, // seletor que abre o foco com imersão
  headless: { type: 'boolean', default: false },
  canal: { type: 'string', default: 'auto' }, // auto | chrome | msedge | chromium
  cdp: { type: 'string' }, // aparelho físico Android: http://127.0.0.1:9222 (via adb forward)
  rede: { type: 'string' }, // 4g | 4g-lenta | nenhuma (padrão: a do perfil; via CDP, a do aparelho)
  aparelho: { type: 'string' },
  fisico: { type: 'boolean', default: false }, // rodando no próprio aparelho de referência (A1)
  marco: { type: 'string', default: '' },
  observacoes: { type: 'string', default: '' },
  saida: { type: 'string', default: path.join(AQUI, 'resultados') },
  planilha: { type: 'string' }, // CSV que recebe uma linha por perfil
  timeout: { type: 'string', default: '30' }, // segundos esperando cada marca
  'permitir-software': { type: 'boolean', default: false },
};

async function abrirNavegador(op) {
  if (op.cdp) return chromium.connectOverCDP(op.cdp);
  const args = [
    '--ignore-gpu-blocklist',
    '--enable-gpu',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []),
  ];
  const canais = op.canal === 'auto' ? ['chrome', 'chromium'] : [op.canal];
  let erro;
  for (const channel of canais) {
    try {
      const navegador = await chromium.launch({ channel, headless: op.headless, args });
      navegador.canal = channel;
      return navegador;
    } catch (e) {
      erro = e;
    }
  }
  throw erro;
}

async function lerGpu(pagina) {
  return pagina.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { webgl2: false, renderer: null, vendor: null };
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const ler = (p) => gl.getParameter(p);
    const dados = {
      webgl2: true,
      renderer: ler(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      vendor: ler(info ? info.UNMASKED_VENDOR_WEBGL : gl.VENDOR),
    };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return dados;
  });
}

async function cargaCpu() {
  const ler = () =>
    os.cpus().reduce(
      ([o, t], c) => {
        const total = Object.values(c.times).reduce((a, b) => a + b, 0);
        return [o + c.times.idle, t + total];
      },
      [0, 0],
    );
  const [o1, t1] = ler();
  await esperar(1000);
  const [o2, t2] = ler();
  return Math.round(100 * (1 - (o2 - o1) / (t2 - t1)));
}

/** Memória privada do maior processo de renderização (aproximação de "memória da aba"; só Windows). */
async function memoriaDaAba(navegador) {
  if (process.platform !== 'win32') return null;
  try {
    const sessao = await navegador.newBrowserCDPSession();
    const { processInfo } = await sessao.send('SystemInfo.getProcessInfo');
    await sessao.detach();
    const ids = processInfo.filter((p) => p.type === 'renderer').map((p) => p.id);
    if (!ids.length) return null;
    const saida = execFileSync('powershell.exe', [
      '-NoProfile',
      '-Command',
      `(Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Maximum).Maximum`,
    ]);
    return mb(Number(saida.toString().trim()) || null);
  } catch {
    return null;
  }
}

async function heapJs(pagina, cdp) {
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  let workers = 0;
  for (const w of pagina.workers()) {
    workers += await w.evaluate(() => performance.memory?.usedJSHeapSize ?? 0).catch(() => 0);
  }
  return mb(usedSize + workers);
}

async function marca(pagina, nome, timeoutMs) {
  return pagina
    .waitForFunction((n) => globalThis.__labColetor?.marcas[n], nome, {
      timeout: timeoutMs,
      polling: 100,
    })
    .then((h) => h.jsonValue())
    .then(Math.round)
    .catch(() => null);
}

/** Centro e raio útil do maior canvas (ou da janela, se não houver canvas). */
async function alvo(pagina) {
  return pagina.evaluate(() => {
    const area = (r) => r.width * r.height;
    const maior = [...document.querySelectorAll('canvas')]
      .map((c) => c.getBoundingClientRect())
      .sort((a, b) => area(b) - area(a))[0];
    const r = maior ?? { x: 0, y: 0, width: innerWidth, height: innerHeight };
    return {
      canvas: Boolean(maior),
      x: r.x + r.width / 2,
      y: r.y + r.height / 2,
      d: Math.min(r.width, r.height) * 0.3,
    };
  });
}

async function durante(ms, passo) {
  const inicio = Date.now();
  for (let t = 0; t < 1; t = (Date.now() - inicio) / ms) {
    await passo(t);
    await esperar(16);
  }
  await passo(1);
}

async function arrastar(pagina, de, ate, ms, button = 'left') {
  await pagina.mouse.move(...de);
  await pagina.mouse.down({ button });
  await durante(ms, (t) =>
    pagina.mouse.move(de[0] + (ate[0] - de[0]) * t, de[1] + (ate[1] - de[1]) * t),
  );
  await pagina.mouse.up({ button });
}

async function tocar(cdp, dedos, ms) {
  const pontos = (t) => dedos(t).map(([x, y], id) => ({ x, y, id }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pontos(0) });
  await durante(ms, (t) =>
    cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pontos(t) }),
  );
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Ciclo fixo de gestos que volta ao ponto de partida: arrastar, aproximar, girar e desfazer. */
function gestos(pagina, cdp, { x, y, d }, toque) {
  const T = 1500;
  if (toque) {
    const par = (raio, ang) => [
      [x + raio * Math.cos(ang), y + raio * Math.sin(ang)],
      [x - raio * Math.cos(ang), y - raio * Math.sin(ang)],
    ];
    const um = (s) => tocar(cdp, (t) => [[x + s * d * (0.5 - t), y + s * d * (0.25 - t / 2)]], T);
    return [
      () => um(1),
      () => tocar(cdp, (t) => par(d * (0.2 + 0.5 * t), 0), T),
      () => tocar(cdp, (t) => par(d * 0.5, t * 1.2), T),
      () => um(-1),
      () => tocar(cdp, (t) => par(d * (0.7 - 0.5 * t), 0), T),
      () => tocar(cdp, (t) => par(d * 0.5, 1.2 * (1 - t)), T),
    ];
  }
  const roda = async (passo) => {
    await pagina.mouse.move(x, y);
    await durante(T, async () => {
      await pagina.mouse.wheel(0, passo);
      await esperar(80);
    });
  };
  return [
    () => arrastar(pagina, [x + d, y + d / 2], [x - d, y - d / 2], T),
    () => roda(-60),
    () => arrastar(pagina, [x - d, y], [x + d, y], T, 'right'),
    () => arrastar(pagina, [x - d, y - d / 2], [x + d, y + d / 2], T),
    () => roda(60),
    () => arrastar(pagina, [x + d, y], [x - d, y], T, 'right'),
  ];
}

async function navegar(pagina, cdp, segundos, toque) {
  const centro = await alvo(pagina);
  const ciclo = gestos(pagina, cdp, centro, toque);
  await pagina.evaluate(() => globalThis.__labColetor.iniciar());
  const fim = Date.now() + segundos * 1000;
  for (let i = 0; Date.now() < fim; i++) await ciclo[i % ciclo.length]();
  const bruto = await pagina.evaluate(() => globalThis.__labColetor.parar());
  return { canvas: centro.canvas, ...resumir(bruto.intervalos, bruto.tarefasLongas) };
}

async function executar(navegador, url, perfil, op) {
  const timeoutMs = Number(op.timeout) * 1000;
  const contexto = op.cdp
    ? navegador.contexts()[0]
    : await navegador.newContext({ ...perfil.contexto, locale: 'pt-BR' });
  const pagina = await contexto.newPage();
  const erros = [];
  pagina.on('pageerror', (e) => erros.push(e.message.slice(0, 200)));
  const pedidos = [];
  const anotar = (req) =>
    pedidos.push(
      req
        .sizes()
        .then((s) => ({
          tipo: req.resourceType(),
          bytes: Math.max(0, s.responseBodySize) + Math.max(0, s.responseHeadersSize),
        }))
        .catch(() => null),
    );
  pagina.on('requestfinished', anotar); // por página: outras abas do aparelho não contam
  const transferidos = async () => (await Promise.all(pedidos)).filter(Boolean);
  const somar = (lista) => mb(lista.reduce((a, p) => a + p.bytes, 0));
  try {
    await pagina.addInitScript({ path: path.join(AQUI, 'coletor.js') });
    if (perfil.memoriaGb) {
      await pagina.addInitScript(
        (gb) => Object.defineProperty(navigator, 'deviceMemory', { get: () => gb }),
        perfil.memoriaGb,
      );
    }
    const cdp = await contexto.newCDPSession(pagina);
    await cdp.send('Network.enable');
    if (op.cdp) await cdp.send('Network.setCacheDisabled', { cacheDisabled: true }); // carga fria sem apagar o cache do aparelho
    if (perfil.rede)
      await cdp.send('Network.emulateNetworkConditions', { offline: false, ...REDES[perfil.rede] });
    if (perfil.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: perfil.cpu });

    // 1. Abrir a vitrine
    const resposta = await pagina.goto(url, { waitUntil: 'load', timeout: timeoutMs * 3 });
    if (resposta && !resposta.ok())
      throw new Error(`HTTP ${resposta.status()} ao abrir ${urlLimpa(url)}`);
    const interativoMs = await marca(pagina, '__mapReady', timeoutMs);
    const atePronto = await transferidos();
    if (op.cdp) await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
    const cargaMs = await pagina.evaluate(() =>
      Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd),
    );
    const vitrine = {
      marcaMapReady: interativoMs != null,
      interativoMs,
      cargaMs,
      ...(await pagina.evaluate(() => globalThis.__labColetor.vitais)),
      dadosAteInterativoMb: interativoMs == null ? null : somar(atePronto),
    };

    // 2. Navegar
    const navegacao = await navegar(pagina, cdp, Number(op.duracao), perfil.toque);
    const heapNavegacao = await heapJs(pagina, cdp);

    // 3. Abrir a ficha (mesma aba, cache aquecido)
    let ficha = null;
    if (op.ficha) {
      await pagina.goto(new URL(op.ficha, url).href, { waitUntil: 'load', timeout: timeoutMs * 3 });
      const pronto = await marca(pagina, '__mapReady', timeoutMs);
      await esperar(1000); // deixa o LCP assentar
      ficha = {
        interativoMs: pronto,
        ...(await pagina.evaluate(() => globalThis.__labColetor.vitais)),
      };
    }

    // 4. Foco com imersão
    let foco = null;
    const botao = pagina.locator(op.foco).first();
    if (await botao.isVisible()) {
      const antes = await pagina.evaluate(() => performance.now());
      if (perfil.toque) {
        // locator.tap() exige hasTouch no contexto, o que não existe via CDP.
        const r = await botao.boundingBox();
        await tocar(cdp, () => [[r.x + r.width / 2, r.y + r.height / 2]], 50);
      } else {
        await botao.click();
      }
      const pronto = await marca(
        pagina,
        '__immersionReady',
        perfil.metas.imersaoMs == null ? 3000 : timeoutMs,
      );
      foco = {
        imersaoMs: pronto == null ? null : Math.round(pronto - antes),
        fps: await navegar(pagina, cdp, Number(op['duracao-foco']), perfil.toque),
      };
    }

    const todos = await transferidos();
    const porTipo = {};
    for (const p of todos) porTipo[p.tipo] = (porTipo[p.tipo] ?? 0) + p.bytes;
    for (const t in porTipo) porTipo[t] = mb(porTipo[t]);
    return {
      vitrine,
      navegacao,
      ficha,
      foco,
      transferencia: { totalMb: somar(todos), pedidos: todos.length, porTipo },
      memoria: {
        heapJsMb: Math.max(heapNavegacao, await heapJs(pagina, cdp)),
        abaMb: op.cdp ? null : await memoriaDaAba(navegador),
      },
      erros: erros.slice(0, 10),
    };
  } finally {
    await (op.cdp ? pagina.close() : contexto.close());
  }
}

export async function medir(url, opcoes = {}) {
  const op = {
    ...Object.fromEntries(Object.entries(OPCOES).map(([k, v]) => [k, v.default])),
    ...opcoes,
  };
  const nomes = op.cdp ? ['android'] : op.perfil === 'ambos' ? Object.keys(PERFIS) : [op.perfil];
  if (nomes.some((n) => !PERFIS[n])) throw new Error(`Perfil desconhecido: ${op.perfil}`);
  if (op.rede && op.rede !== 'nenhuma' && !REDES[op.rede])
    throw new Error(`Rede desconhecida: ${op.rede}`);
  const relatorio = {
    data: new Date().toISOString(),
    url: urlLimpa(url),
    tipo: op.cdp || op.fisico ? 'fisico' : 'substituto',
    roteiro: {
      execucoes: Number(op.execucoes),
      navegacaoS: Number(op.duracao),
      focoS: Number(op['duracao-foco']),
    },
    maquina: {
      so: `${os.type()} ${os.release()}`,
      cpu: os.cpus()[0].model.trim(),
      ramGb: Math.round(os.totalmem() / 2 ** 30),
      cargaCpuInicialPct: await cargaCpu(),
    },
    perfis: {},
  };
  const navegador = await abrirNavegador(op);
  try {
    relatorio.navegador = {
      canal: op.cdp ? 'cdp' : navegador.canal,
      versao: navegador.version(),
      headless: op.cdp ? false : op.headless,
    };
    const sonda = await (op.cdp ? navegador.contexts()[0] : navegador).newPage();
    relatorio.gpu = await lerGpu(sonda);
    // Só vale como aparelho físico se o navegador conectado for um Android.
    if (op.cdp && !/Android/.test(await sonda.evaluate(() => navigator.userAgent)))
      relatorio.tipo = 'substituto';
    await sonda.close();
    relatorio.gpu.acelerada = !gpuPorSoftware(relatorio.gpu.renderer);
    const valido = relatorio.gpu.acelerada || op['permitir-software'];

    for (const nome of nomes) {
      const base = PERFIS[nome];
      const perfil = op.cdp ? { ...base, cpu: 1, rede: null, memoriaGb: null } : { ...base };
      if (op.rede) perfil.rede = op.rede === 'nenhuma' ? null : op.rede;
      const execucoes = [];
      for (let i = 0; i < Number(op.execucoes); i++) {
        console.error(`[${nome}] execução ${i + 1}/${op.execucoes}`);
        execucoes.push(await executar(navegador, url, perfil, op));
      }
      const resumo = consolidar(execucoes);
      const avaliacao = avaliar(resumo, perfil.metas);
      relatorio.perfis[nome] = {
        aparelho: op.aparelho ?? (op.cdp ? 'Navegador conectado via CDP' : perfil.aparelho),
        emulacao: { ...(op.cdp ? {} : perfil.contexto), cpu: perfil.cpu, rede: perfil.rede },
        resumo,
        avaliacao,
        resultado: veredito(avaliacao, valido),
        execucoes,
      };
    }
  } finally {
    await navegador.close();
  }

  mkdirSync(op.saida, { recursive: true });
  const arquivo = path.join(op.saida, `lab-${relatorio.data.replace(/[:.]/g, '-')}.json`);
  writeFileSync(arquivo, `${JSON.stringify(relatorio, null, 2)}\n`);
  if (op.planilha) {
    for (const p of Object.values(relatorio.perfis)) {
      const r = p.resumo;
      appendFileSync(
        op.planilha,
        `${linhaCsv({
          data: relatorio.data.slice(0, 10),
          marco: op.marco,
          aparelho: p.aparelho,
          tipo: relatorio.tipo,
          url: relatorio.url,
          execucoes: relatorio.roteiro.execucoes,
          interativo_p75_ms: r.interativoMs,
          fps_medio: r.fpsMedio,
          fps_p5: r.fpsP5,
          ficha_lcp_p75_ms: r.fichaLcpMs,
          imersao_p75_ms: r.imersaoMs,
          fps_foco: r.fpsFoco,
          dados_ate_interativo_mb: r.dadosMb,
          total_mb: r.totalMb,
          heap_js_mb: r.heapJsMb,
          memoria_aba_mb: r.memoriaAbaMb,
          gpu: relatorio.gpu.renderer,
          resultado: p.resultado,
          observacoes: op.observacoes,
        })}\n`,
      );
    }
  }
  return { relatorio, arquivo };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ options: OPCOES, allowPositionals: true });
  if (positionals.length !== 1) {
    console.error(
      'Uso: node medir.mjs <url> [--perfil notebook|android|ambos] [--ficha <url>] [--headless] ...',
    );
    process.exit(1);
  }
  const { relatorio, arquivo } = await medir(positionals[0], values);
  console.log(
    `GPU: ${relatorio.gpu.renderer} (acelerada: ${relatorio.gpu.acelerada ? 'sim' : 'NÃO'})`,
  );
  for (const [nome, p] of Object.entries(relatorio.perfis)) {
    console.log(`\n${nome}: ${p.resultado}`);
    console.table(p.avaliacao);
  }
  console.log(`JSON: ${arquivo}`);
  // 0 = mediu (o veredito está no JSON); 2 = sem GPU real, resultado não vale.
  process.exitCode = Object.values(relatorio.perfis).some((p) => p.resultado === 'invalido')
    ? 2
    : 0;
}
