// E14-04 no `verify`: o conjunto está íntegro, as respostas de referência passam nas checagens e
// o relatório versionado é o deste código. Nada aqui sai pela rede.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { avaliarTextos, rodarCasos, textoAvaliado } from '@imobiliary/jobs/ai/avaliacao';
import { type CasoDeAvaliacao, type ClienteDeIa, FalhaDaIa } from '@imobiliary/shared/ai';
import { ListingType, LocationLevel, Purpose } from '@imobiliary/shared/contracts';
import { describe, expect, it, vi } from 'vitest';
import { avaliar, impressao } from './avaliacao';
import { carregarConjunto, clienteDeReferencia, fotosEsperadas, RAIZ } from './conjunto';

const conjunto = carregarConjunto();
const { casos, fotos } = conjunto;

const rodar = (cliente: (caso: CasoDeAvaliacao) => ClienteDeIa, tetoMicroUsd = 1e9) =>
  rodarCasos({
    casos,
    tarefa: textoAvaliado,
    cliente,
    modelo: 'claude-haiku-5-5',
    tetoMicroUsd,
  });

describe('conjunto', () => {
  it('são 50 imóveis, com todos os tipos, finalidades e níveis de localização', () => {
    expect(casos.map((c) => c.id)).toEqual(
      Array.from({ length: 50 }, (_, i) => `ia-${String(i + 1).padStart(3, '0')}`),
    );
    const vistos = (campo: (c: CasoDeAvaliacao) => unknown) => new Set(casos.map(campo)).size;
    expect(vistos((c) => c.imovel.tipo)).toBe(ListingType.options.length);
    expect(vistos((c) => c.imovel.finalidade)).toBe(Purpose.options.length);
    expect(vistos((c) => c.nivelLocalizacao)).toBe(LocationLevel.options.length);
    expect(casos.some((c) => c.entorno.length === 0)).toBe(true);
  });

  it('não tem contato nem endereço, e os lugares do entorno são fictícios', () => {
    const texto = JSON.stringify(casos);
    expect(texto).not.toMatch(/@|\(?\d{2}\)?\s?9\d{4}-?\d{4}|(?<!\p{L})(Rua|Avenida)\s/u);
    for (const item of casos.flatMap((c) => c.entorno)) expect(item.nome).toContain('(Exemplo)');
  });

  it('as fotos de exemplo são as do gabarito, com os quatro defeitos', () => {
    for (const [chave, foto] of fotos) {
      const bytes = readFileSync(join(RAIZ, foto.arquivo));
      expect(createHash('sha256').update(bytes).digest('hex'), chave).toBe(foto.sha256);
    }
    const flags = casos.flatMap((c) => fotosEsperadas(c, conjunto)).flatMap((f) => f.flags);
    expect(new Set(flags)).toEqual(new Set(['escura', 'tremida', 'torta', 'duplicada']));
  });
});

describe('texto com a IA gravada', () => {
  it('as 50 respostas de referência passam sem nenhum achado', async () => {
    const { execucoes, custoMicroUsd } = await rodar(clienteDeReferencia);
    const avaliacao = avaliarTextos(execucoes);
    expect(avaliacao.casos.flatMap((c) => c.achados.map((a) => `${c.id} ${a.mensagem}`))).toEqual(
      [],
    );
    expect(avaliacao).toMatchObject({ respondidos: 50, limpos: 50, aprovado: true });
    expect(custoMicroUsd).toBe(0);
  });

  it('um número inventado em um só imóvel reprova', async () => {
    const { execucoes } = await rodar((caso) =>
      clienteDeReferencia(
        caso.id === 'ia-007'
          ? { ...caso, esperado: { ...caso.esperado, titulo: 'Sala a 97 m em linha reta' } }
          : caso,
      ),
    );
    expect(avaliarTextos(execucoes)).toMatchObject({ limpos: 49, aprovado: false });
  });

  it('falha da API conta contra o modelo; sem teto, nada é chamado', async () => {
    const gerar = vi.fn(() => Promise.reject(new FalhaDaIa('nao', true, 529)));
    const comFalha = await rodar(() => ({ gerar }));
    expect(avaliarTextos(comFalha.execucoes)).toMatchObject({ respondidos: 0, aprovado: false });
    gerar.mockClear();
    const semTeto = await rodar(() => ({ gerar }), 0);
    expect(gerar).not.toHaveBeenCalled();
    expect(semTeto.execucoes.every((e) => e.motivo === 'teto')).toBe(true);
  });
});

describe('relatório', () => {
  it('o versionado é o deste código, prompt, modelos e conjunto', async () => {
    const { relatorio, aprovado } = await avaliar(conjunto);
    const versionado = readFileSync(join(import.meta.dirname, 'relatorio.md'), 'utf8');
    expect(
      versionado.replaceAll('\r\n', '\n'),
      'relatório velho: rode `pnpm --filter @imobiliary/tests ia:avaliar` e versione',
    ).toBe(relatorio);
    expect(aprovado).toBe(true);
  });

  it('a impressão muda quando muda o que vai ao modelo', () => {
    const [primeiro, ...resto] = casos;
    const outro = { ...primeiro!, tom: 'sofisticado' as const };
    expect(impressao({ casos: [outro, ...resto], fotos })).not.toBe(impressao(conjunto));
  });

  it('a rodada real usa o cliente da Anthropic (aqui com `fetch` falso)', async () => {
    const corpo = {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-haiku-5-5',
      content: [{ type: 'text', text: '{"titulo":"Imóvel avaliado","descricao":"Com 97 vagas."}' }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 700, output_tokens: 90 },
    };
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(Response.json(corpo)));
    const real = {
      chave: 'chave-de-teste',
      modelo: 'claude-haiku-5-5' as const,
      tetoUsd: 1,
      quando: new Date('2026-12-02T12:00:00Z'),
      fetch,
    };
    const { relatorio, aprovado } = await avaliar(conjunto, { real });
    expect(fetch).toHaveBeenCalledTimes(50);
    expect(aprovado).toBe(false);
    expect(relatorio).toContain('| Números fora dos dados | 50 |');
    expect(relatorio).toContain('| Custo estimado | US$ 0.005750 |');
  });
});
