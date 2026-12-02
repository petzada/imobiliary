#!/usr/bin/env node
// Sobe a página falsa em 127.0.0.1, roda o roteiro curto nos dois perfis e confere as medidas.
// Argumentos extras vão para o medir (ex.: --headless). Com --servir, só sobe a página.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { parseArgs } from 'node:util';
import { OPCOES, medir } from './medir.mjs';

const DADOS = randomBytes(400_000);
const html = readFileSync(new URL('./fixtures/vitrine.html', import.meta.url));
const gestos = []; // um registro por página fechada
const servidor = createServer(async (req, res) => {
  if (req.url === '/eventos') {
    let corpo = '';
    for await (const parte of req) corpo += parte;
    gestos.push(JSON.parse(corpo));
    return res.writeHead(204).end();
  }
  const dados = req.url.startsWith('/dados.bin');
  res.writeHead(200, {
    'content-type': dados ? 'application/octet-stream' : 'text/html',
    'cache-control': 'no-store',
  });
  res.end(dados ? DADOS : html);
});

// Sem os padrões do medir: só o que foi digitado substitui o roteiro curto.
const semPadrao = Object.fromEntries(Object.entries(OPCOES).map(([k, { type }]) => [k, { type }]));
const { values } = parseArgs({ options: { ...semPadrao, servir: { type: 'boolean' } } });
await new Promise((ok) => servidor.listen(values.servir ? 8788 : 0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${servidor.address().port}/`;

if (values.servir) {
  console.log(url);
} else {
  try {
    const { relatorio, arquivo } = await medir(url, {
      execucoes: '1',
      duracao: '10',
      'duracao-foco': '3',
      ficha: '/ficha',
      ...values,
    });
    console.log(`GPU: ${relatorio.gpu.renderer}`);
    assert.ok(relatorio.gpu.webgl2, 'sem WebGL 2');
    assert.ok(relatorio.gpu.acelerada || values['permitir-software'], 'WebGL por software');
    for (const [nome, p] of Object.entries(relatorio.perfis)) {
      const [e] = p.execucoes;
      console.log(nome, p.resultado, p.resumo);
      assert.deepEqual(e.erros, []);
      assert.ok(e.vitrine.interativoMs > 0, 'marca __mapReady não registrada');
      assert.ok(
        e.vitrine.dadosAteInterativoMb >= 0.4,
        'download feito pelo worker não foi contado',
      );
      assert.ok(e.navegacao.canvas && e.navegacao.fpsMedio > 5, 'fps não medido');
      assert.ok(
        e.ficha.lcpMs !== undefined && e.foco.imersaoMs >= 250,
        'ficha ou foco não medidos',
      );
      assert.ok(e.memoria.heapJsMb > 0, 'heap não medido');
      // 400 KB a 9 Mbps levam mais de 350 ms: prova que o 4G alcança o download do worker.
      if (nome === 'android') assert.ok(e.vitrine.interativoMs >= 500, 'rede 4G não aplicada');
      const chegou = gestos.some((g) =>
        nome === 'android' ? g.toques > 0 : g.mouse > 0 && g.roda > 0,
      );
      assert.ok(chegou, 'gestos não chegaram ao canvas');
    }
    console.log(`Autoteste OK. JSON: ${arquivo}`);
  } finally {
    servidor.close();
  }
}
