import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'vitest';
import {
  COLUNAS,
  PERFIS,
  avaliar,
  consolidar,
  gpuPorSoftware,
  linhaCsv,
  resumir,
  urlLimpa,
  veredito,
} from './lib.mjs';

test('fps médio e p5', () => {
  // 90 quadros de 16 ms e 10 de 50 ms.
  const r = resumir([...Array(90).fill(16), ...Array(10).fill(50)], [60]);
  assert.equal(r.fpsMedio, 51.5);
  assert.equal(r.fpsP5, 20);
  assert.equal(r.piorQuadroMs, 50);
  assert.equal(r.tarefasLongas, 1);
  assert.equal(resumir([]), null);
});

test('detecta WebGL por software', () => {
  assert.equal(gpuPorSoftware('ANGLE (Intel, Intel(R) UHD Graphics Direct3D11)'), false);
  assert.equal(gpuPorSoftware('ANGLE (Google, Vulkan (SwiftShader Device))'), true);
  assert.equal(gpuPorSoftware('ANGLE (Microsoft, Microsoft Basic Render Driver)'), true);
  assert.equal(gpuPorSoftware(null), true);
});

const execucao = (interativoMs, fpsMedio) => ({
  vitrine: { interativoMs, dadosAteInterativoMb: 0.8 },
  navegacao: { fpsMedio, fpsP5: fpsMedio - 10 },
  ficha: null,
  foco: null,
  transferencia: { totalMb: 2 },
  memoria: { heapJsMb: 40, abaMb: 200 },
});

test('consolida execuções e compara com a §9.7', () => {
  const r = consolidar([
    execucao(1000, 60),
    execucao(4000, 55),
    execucao(2000, 40),
    execucao(2500, 58),
  ]);
  assert.equal(r.interativoMs, 2500);
  assert.equal(r.fpsMedio, 55);
  const a = avaliar(r, PERFIS.notebook.metas);
  assert.equal(a.find((x) => x.metrica === 'interativoMs').situacao, 'ok');
  assert.equal(a.find((x) => x.metrica === 'fichaLcpMs').situacao, 'sem dado');
  assert.equal(veredito(a, true), 'incompleto');
  assert.equal(veredito(a, false), 'invalido');
  assert.equal(veredito(avaliar({ ...r, fpsMedio: 20 }, PERFIS.notebook.metas), true), 'falhou');
});

test('sem a marca em alguma execução não há p75', () => {
  assert.equal(consolidar([execucao(1000, 60), execucao(null, 60)]).interativoMs, null);
});

test('planilha escapa vírgulas e a URL perde query', () => {
  assert.ok(linhaCsv({ gpu: 'ANGLE (Intel, UHD)' }).includes('"ANGLE (Intel, UHD)"'));
  assert.equal(linhaCsv({}).split(',').length, COLUNAS.length);
  assert.equal(
    urlLimpa('http://u:s@localhost:3000/imovel?token=abc#x'),
    'http://localhost:3000/imovel',
  );
});

test('cabeçalho da planilha versionada acompanha o script', async () => {
  const csv = await readFile(
    new URL('../../docs/revisoes/laboratorio/resultados.csv', import.meta.url),
    'utf8',
  );
  const [cabecalho, ...linhas] = csv.trim().split(/\r?\n/);
  assert.equal(cabecalho, COLUNAS.join(','));
  // Linhas sem aspas (as pendentes, escritas à mão) têm uma célula por coluna.
  for (const l of linhas.filter((x) => !x.includes('"')))
    assert.equal(l.split(',').length, COLUNAS.length, l);
});
