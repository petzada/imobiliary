import { describe, expect, it } from 'vitest';
import { lerRotas } from '../full/rotas.mjs';
import { configurar, orcamentos } from './orcamentos.mjs';

const limite = (tipo, perfil, auditoria) =>
  orcamentos(tipo, perfil)[auditoria]?.[1].maxNumericValue;

describe('orçamentos do Lighthouse (§9.7)', () => {
  it.each([
    ['ficha', 'desktop', 'largest-contentful-paint', 2000],
    ['ficha', 'celular', 'largest-contentful-paint', 2500],
    ['vitrine', 'celular', 'resource-summary:script:size', 120_000],
    ['painel', 'desktop', 'resource-summary:script:size', 250_000],
    ['vitrine', 'desktop', 'resource-summary:total:size', 1_500_000],
    ['vitrine', 'celular', 'resource-summary:total:size', 1_000_000],
    ['painel', 'celular', 'cumulative-layout-shift', 0.1],
    ['site', 'desktop', 'total-blocking-time', 200],
  ])('%s no %s: %s ≤ %d', (tipo, perfil, auditoria, valor) => {
    expect(limite(tipo, perfil, auditoria)).toBe(valor);
  });

  it('confere o orçamento de todas as rotas declaradas', () => {
    const base = 'http://127.0.0.1:1';
    const { ci } = configurar({ base, perfil: 'celular' });
    expect(ci.collect.url).toHaveLength(lerRotas().length);
    for (const url of ci.collect.url) {
      const regras = ci.assert.assertMatrix.filter((m) =>
        new RegExp(m.matchingUrlPattern).test(url),
      );
      expect(regras, url).toHaveLength(1);
    }
  });

  it('recusa rodar sem endereço', () => {
    expect(() => configurar({ perfil: 'desktop' })).toThrow('LH_BASE_URL');
  });
});
