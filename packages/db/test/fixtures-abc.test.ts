// Geradores das fixtures (E02-05): determinismo, contratos e tamanhos. Sem banco.
import { checkPublish, ListingCard, ListingPrivate } from '@imobiliary/shared/contracts';
import { describe, expect, it } from 'vitest';
import {
  ABC_BBOX,
  abcFixture,
  brokerageFixture,
  fixtureCards,
  loadFixtures,
} from '../src/fixtures';

describe('fixtures do ABC', () => {
  it('a mesma semente gera os mesmos dados, e outra semente, outros', () => {
    expect(abcFixture(200)).toEqual(abcFixture(200));
    expect(abcFixture(200, { semente: 7 }).listings).not.toEqual(abcFixture(200).listings);
  });

  it('200 e 2.000 imóveis publicáveis, dentro do ABC e marcados como exemplo', () => {
    for (const total of [200, 2000] as const) {
      const org = abcFixture(total);
      expect(org.listings).toHaveLength(total);
      for (const listing of org.listings) {
        ListingPrivate.parse(listing);
        expect(checkPublish(listing, 5).erros).toEqual([]);
        expect(listing.titulo).toContain('(Exemplo)');
        const { lat, lon } = listing.geom!;
        expect(lon).toBeGreaterThan(ABC_BBOX.oeste);
        expect(lon).toBeLessThan(ABC_BBOX.leste);
        expect(lat).toBeGreaterThan(ABC_BBOX.sul);
        expect(lat).toBeLessThan(ABC_BBOX.norte);
      }
      expect(new Set(org.listings.map((item) => item.codigo)).size).toBe(total);
      const cards = fixtureCards(org);
      expect(cards).toHaveLength(total);
      cards.forEach((card) => ListingCard.parse(card));
      expect(new Set(org.listings.map((item) => item.cidade)).size).toBe(7);
    }
  });

  it('a imobiliária tem 3 corretores responsáveis, estados variados, leads e visitas', () => {
    const org = brokerageFixture();
    const brokers = org.memberships.filter((member) => member.papel === 'corretor');
    expect(brokers).toHaveLength(3);
    expect(org.organization.tipo).toBe('imobiliaria');
    expect(new Set(org.listings.map((item) => item.responsavelId))).toEqual(
      new Set(brokers.map((member) => member.userId)),
    );
    expect(new Set(org.listings.map((item) => item.status)).size).toBeGreaterThan(4);
    org.listings.forEach((listing) => ListingPrivate.parse(listing));
    fixtureCards(org).forEach((card) => ListingCard.parse(card));
    expect(org.leads).toHaveLength(6);
    expect(org.visits).toHaveLength(3);
    for (const user of org.users) {
      expect(user.email).toMatch(/\.test$/);
      expect(user.telefone).toMatch(/^1190000/);
    }
  });

  it('o gerador de carga divide o total sem repetir ids', () => {
    const orgs = [...loadFixtures({ organizacoes: 30, imoveis: 1_505 })];
    expect(orgs).toHaveLength(30);
    expect(orgs.map((org) => org.listings.length).reduce((a, b) => a + b)).toBe(1_505);
    for (const pick of [
      (org: (typeof orgs)[number]) => org.organization.id,
      (org: (typeof orgs)[number]) => org.organization.slug,
    ]) {
      expect(new Set(orgs.map(pick)).size).toBe(30);
    }
    const ids = orgs.flatMap((org) => org.listings.map((item) => item.id));
    expect(new Set(ids).size).toBe(1_505);
    // 3.000 organizações é o padrão; o gerador é preguiçoso.
    expect(loadFixtures().next().value?.listings).toHaveLength(50);
  });
});
