// De onde vêm os bytes e o tempo até o mapa ficar interativo no perfil `android` do laboratório
// (CPU 4x, 4G). Serve para explicar o número do laboratório, não para substituí-lo.
// Uso: node packages/map/prova/medir-carga.mjs [--execucoes 3]
/* global window */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { PERFIS, REDES } from '../../../tests/lab/lib.mjs';
import { abrirNavegador, cargaCpu, endereco, mediana, opcoes } from './navegador.mjs';

const op = opcoes({ execucoes: { type: 'string', default: '3' } });
const VARIANTES = [
  { nome: 'hibrido', parametros: {} },
  { nome: 'tiles-xyz', parametros: { fonte: 'xyz' } },
  { nome: 'sem-relevo', parametros: { terreno: '0' } },
  { nome: 'sem-predios', parametros: { predios: 'nao' } },
];

const grupo = (url) => {
  const tile = /-(dem|base|predios)\.2026-12-m0[./]/.exec(url);
  if (tile) return tile[1] === 'dem' ? 'relevo' : tile[1];
  return url.includes('/assets/') ? 'codigo' : 'outros';
};

async function carregar(navegador, parametros) {
  const perfil = PERFIS.android;
  const contexto = await navegador.newContext({ ...perfil.contexto, locale: 'pt-BR' });
  const pagina = await contexto.newPage();
  const cdp = await contexto.newCDPSession(pagina);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...REDES[perfil.rede] });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: perfil.cpu });
  const pedidos = [];
  pagina.on('requestfinished', (r) =>
    pedidos.push(
      r.sizes().then((s) => ({
        grupo: grupo(r.url()),
        bytes: s.responseBodySize + s.responseHeadersSize,
      })),
    ),
  );
  await pagina.goto(endereco(op, parametros));
  await pagina.waitForFunction('window.__mapReady === true', null, { timeout: 60_000 });
  const lista = await Promise.all(pedidos);
  const tempos = await pagina.evaluate(() => window.__prova.tempos);
  await contexto.close();
  const porGrupo = {};
  for (const { grupo: g, bytes } of lista) {
    porGrupo[g] ??= { pedidos: 0, kb: 0 };
    porGrupo[g].pedidos++;
    porGrupo[g].kb += bytes / 1000;
  }
  for (const g of Object.values(porGrupo)) g.kb = Math.round(g.kb);
  return { tempos, porGrupo };
}

mkdirSync(op.saida, { recursive: true });
const navegador = await abrirNavegador();
const relatorio = { data: new Date().toISOString(), variantes: [] };
try {
  // Intercaladas, para a carga da máquina pesar igual em todas.
  const execucoes = VARIANTES.map(() => []);
  for (let i = 0; i < Number(op.execucoes); i++) {
    for (const [j, variante] of VARIANTES.entries()) {
      const carga = await cargaCpu(1000);
      execucoes[j].push({
        cargaCpuPct: carga,
        ...(await carregar(navegador, variante.parametros)),
      });
    }
  }
  for (const [j, { nome }] of VARIANTES.entries()) {
    const m = (k) => Math.round(mediana(execucoes[j].map((e) => e.tempos[k])));
    const resumo = {
      nome,
      bibliotecaMs: m('biblioteca'),
      interativoMs: m('idle'),
      porGrupo: execucoes[j][0].porGrupo,
      cargaCpuPct: execucoes[j].map((e) => e.cargaCpuPct),
    };
    console.log(JSON.stringify(resumo));
    relatorio.variantes.push({ ...resumo, execucoes: execucoes[j] });
  }
} finally {
  await navegador.close();
}
writeFileSync(path.join(op.saida, 'carga.json'), `${JSON.stringify(relatorio, null, 2)}\n`);
