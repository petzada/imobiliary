import { describe, expect, it } from 'vitest';

import {
  cabeNoTeto,
  custoEmMicroUsd,
  custoMaximoEmMicroUsd,
  emAlerta,
  gravarErro,
  janelaDoMes,
  lerSaidaDeTexto,
  type LinhaDeTrabalho,
  paraAiJob,
  pedidoDeTexto,
  resumirCustos,
  tokensDeEntradaMaximos,
  usdEmCentavos,
} from './index';

describe('custo', () => {
  it('conta pelo preço do modelo, com a faixa do Haiku acima de 100 mil tokens', () => {
    const uso = { modelo: 'claude-haiku-5-5', entrada: 100_000, saida: 1000 };
    expect(custoEmMicroUsd([uso])).toBe(10_500);
    expect(custoEmMicroUsd([{ ...uso, entrada: 100_001 }])).toBe(52_501);
  });

  it('reserva o Sonnet com a repetição por recusa; modelo desconhecido sai pelo mais caro', () => {
    expect(custoMaximoEmMicroUsd('claude-sonnet-5-5', 1000, 1000)).toBe(24_000);
    expect(custoEmMicroUsd([{ modelo: 'novo', entrada: 1000, saida: 1000 }])).toBe(12_000);
  });

  it('o teto de entrada cresce com o texto e com a imagem', () => {
    const base = pedidoDeTexto({}, 'direto', 'claude-haiku-5-5');
    const imagem = {
      tipo: 'imagem' as const,
      mimeType: 'image/webp' as const,
      base64: '',
      largura: 800,
      altura: 600,
    };
    const comFoto = { ...base, partes: [...base.partes, imagem] };
    expect(tokensDeEntradaMaximos(comFoto) - tokensDeEntradaMaximos(base)).toBe(1060);
  });
});

describe('limites', () => {
  it('o mês é o de São Paulo', () => {
    expect(janelaDoMes(new Date('2026-12-01T02:59:59Z')).mes).toBe('2026-11');
    expect(janelaDoMes(new Date('2026-12-01T03:00:00Z'))).toEqual({
      mes: '2026-12',
      inicio: new Date('2026-12-01T03:00:00Z'),
      fim: new Date('2027-01-01T03:00:00Z'),
    });
  });

  it('teto de US$ 3 e alerta a 80%', () => {
    expect(cabeNoTeto(2_999_000, 1000)).toBe(true);
    expect(cabeNoTeto(2_999_000, 1001)).toBe(false);
    expect(emAlerta(2_399_999)).toBe(false);
    expect(emAlerta(2_400_000)).toBe(true);
  });

  it('centavos sempre para cima, sem sobra de ponto flutuante', () => {
    expect(usdEmCentavos(152)).toBe(0.01);
    expect(usdEmCentavos(120_000)).toBe(0.12);
    expect(usdEmCentavos(3_000_000)).toBe(3);
  });

  it('resume o custo do mês para o admin', () => {
    const resumo = resumirCustos('2026-12', [
      { orgId: 'a', nome: 'A', textos: 1, custoUsd: '0.000152' },
      { orgId: 'b', nome: 'B', textos: 9, custoUsd: '2.500000' },
    ]);
    expect(resumo.totalUsd).toBe(2.51);
    expect(resumo.organizacoes.map((o) => [o.orgId, o.custoUsd, o.alerta])).toEqual([
      ['b', 2.5, true],
      ['a', 0.01, false],
    ]);
  });
});

describe('texto', () => {
  it('só leva os campos permitidos e as características da lista', () => {
    const imovel = {
      tipo: 'casa',
      preco: 1,
      caracteristicas: ['piscina', 'ligar 11 91234-5678'],
      numero: '55',
      descricao: 'segredo',
      geom: { lat: -23.1 },
    };
    const [parte] = pedidoDeTexto(imovel, 'direto', 'claude-haiku-5-5').partes;
    expect(parte).toEqual({
      tipo: 'texto',
      texto: '{"tom":"direto","imovel":{"tipo":"casa","preco":1,"caracteristicas":["piscina"]}}',
    });
  });

  it('recusa resposta quebrada ou fora dos limites', () => {
    expect(lerSaidaDeTexto('não é json')).toBeNull();
    expect(lerSaidaDeTexto(JSON.stringify({ titulo: 't', descricao: 'd'.repeat(601) }))).toBeNull();
    expect(lerSaidaDeTexto('{"titulo":"t","descricao":"d"}')).toEqual({
      titulo: 't',
      descricao: 'd',
      avisos: [],
    });
  });
});

describe('visão do trabalho', () => {
  const linha: LinhaDeTrabalho = {
    id: 'j1',
    listingId: 'l1',
    tipo: 'texto',
    status: 'pendente',
    resultado: { tom: 'direto' },
    erro: null,
    criadoEm: new Date('2026-12-02T12:00:00Z'),
  };

  it('não expõe o controle interno', () => {
    expect(paraAiJob(linha, linha.criadoEm)).toMatchObject({ resultado: null, erro: null });
  });

  it('trabalho aberto há tempo demais aparece como erro', () => {
    const depois = new Date('2026-12-02T12:20:00Z');
    expect(paraAiJob(linha, depois)).toMatchObject({
      status: 'erro',
      erro: { code: 'servico_indisponivel' },
    });
  });

  it('erro gravado volta como no contrato; texto estranho vira erro interno', () => {
    const erro = { ...linha, status: 'erro' as const };
    expect(paraAiJob({ ...erro, erro: gravarErro('limite_ia') }).erro?.code).toBe('limite_ia');
    expect(paraAiJob({ ...erro, erro: 'qualquer' }).erro?.code).toBe('erro_interno');
  });
});
