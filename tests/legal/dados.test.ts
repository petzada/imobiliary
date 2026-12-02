// As regras legais sobre os dados que a vitrine publica: demonstração (stubs) e fixtures do seed.
// O filtro no banco (sem CRECI validado nada sai; vendido sai sem valores) é coberto por
// `packages/db/test/location.test.ts`.
import { brokerageFixture, fixtureCards } from '@imobiliary/db/fixtures';
import {
  bloqueiosPorCreci,
  checarImovelPublico,
  checarOrgPublica,
  distanciasSemLinhaReta,
} from '@imobiliary/shared/legal';
import { demoListings, demoOrg, demoOrgPrivate, demoUser } from '@imobiliary/shared/stubs';
import { describe, expect, it } from 'vitest';

const fixture = brokerageFixture();

const FONTES = [
  { nome: 'demonstração', org: demoOrg, imoveis: demoListings },
  { nome: 'fixture de imobiliária', org: fixture.organization, imoveis: fixtureCards(fixture) },
];

describe.each(FONTES)('dados públicos: $nome', ({ org, imoveis }) => {
  it('cumprem as regras legais', () => {
    expect(imoveis.length, 'SEM ALVO: fonte sem imóveis').toBeGreaterThan(0);
    // A fixture só tem cards; o CRECI-J na ficha é cobrado onde há ficha.
    const comFicha = imoveis.some((imovel) => 'corretor' in imovel) ? org : undefined;
    expect([
      ...checarOrgPublica(org),
      ...imoveis.flatMap((imovel) => checarImovelPublico(imovel, comFicha)),
    ]).toEqual([]);
  });
});

describe('seed', () => {
  it('só publica com CRECI validado', () => {
    expect(bloqueiosPorCreci(demoOrgPrivate, demoUser)).toEqual([]);
    for (const responsavel of fixture.users)
      expect(bloqueiosPorCreci(fixture.organization, responsavel)).toEqual([]);
  });

  it('não tem distância no texto de nenhum imóvel sem "linha reta"', () => {
    const textos = fixture.listings.flatMap((item) => [item.titulo ?? '', item.descricao ?? '']);
    expect(textos.flatMap((t) => distanciasSemLinhaReta(t, { textoLivre: true }))).toEqual([]);
  });
});
