import { describe, expect, it } from 'vitest';

import {
  checkPublish,
  ListingCard,
  ListingPrivate,
  ListingPublic,
  nearbyListFor,
  toListingCard,
  walkingMinutes,
} from '../index';

const photo = {
  id: 'f1',
  largura: 1600,
  altura: 1067,
  comodo: 'sala',
  urls: { w320: '/fotos/f1-320.webp', w800: '/fotos/f1-800.webp', w1600: '/fotos/f1-1600.webp' },
};
const place = {
  ponto: { lat: -23.6559, lon: -46.5295 },
  bairro: 'Centro',
  cidade: 'Santo André',
  uf: 'SP',
  codigoIbge: '3547809',
};
const approximate = { nivel: 'aproximada', ...place, raioM: 400 };
const card = {
  id: 'a1',
  codigo: 'MTA1',
  slug: 'apartamento-2-dormitorios-centro',
  status: 'publicado',
  finalidade: 'venda',
  tipo: 'apartamento',
  titulo: 'Apartamento de 2 dormitórios perto do Paço',
  preco: 465000,
  areaUtil: 68,
  areaTotal: null,
  quartos: 2,
  vagas: 1,
  pavimentos: 6,
  localizacao: approximate,
  capa: photo,
  publicadoEm: '2026-11-01T12:00:00Z',
  atualizadoEm: '2026-12-01T12:00:00-03:00',
};
const full = {
  ...card,
  descricao: 'Reformado, com cozinha planejada.',
  condominio: 620,
  iptuAnual: 1320,
  suites: 1,
  banheiros: 2,
  andar: 4,
  ano: 2010,
  aceitaPet: true,
  mobiliado: false,
  caracteristicas: ['elevador', 'reformado'],
  tourUrl: null,
  fotos: [photo],
  corretor: { nome: 'Marina Toledo', fotoUrl: null, creci: { numero: '0', uf: 'SP', tipo: 'F' } },
  imobiliaria: null,
};

describe('ListingPublic (RNF-20)', () => {
  it('aceita a ficha válida', () => {
    expect(ListingPublic.parse(full)).toEqual(full);
  });

  const leaks: Record<string, unknown> = {
    geom: { lat: -23.6, lon: -46.5 },
    lat: -23.6,
    lon: -46.5,
    numero: '123',
    complemento: 'apto 41',
    cep: '09015000',
    rua: 'Rua Monte Casseros',
    buildingRef: 'overture-1',
    orgId: 'org1',
  };

  it.each(Object.entries(leaks))('rejeita o campo extra %s', (field, value) => {
    expect(ListingPublic.safeParse({ ...full, [field]: value }).success).toBe(false);
    expect(ListingCard.safeParse({ ...card, [field]: value }).success).toBe(false);
  });

  it.each(['geom', 'numero', 'complemento', 'rua', 'buildingRef'])(
    'no nível aproximado rejeita localizacao.%s',
    (field) => {
      const localizacao = { ...approximate, [field]: 'x' };
      expect(ListingPublic.safeParse({ ...full, localizacao }).success).toBe(false);
    },
  );

  it('só libera prédio no nível exata e nunca número ou complemento', () => {
    const exact = { nivel: 'exata', ...place, rua: 'Rua Laura', buildingRef: 'b1' };
    const street = { nivel: 'rua', ...place, rua: 'Rua Laura' };
    const parse = (localizacao: unknown) => ListingPublic.safeParse({ ...full, localizacao });
    expect(parse(exact).success).toBe(true);
    expect(parse(street).success).toBe(true);
    expect(parse({ ...street, buildingRef: 'b1' }).success).toBe(false);
    expect(parse({ ...exact, numero: '10' }).success).toBe(false);
    expect(parse({ ...exact, complemento: 'fundos' }).success).toBe(false);
  });

  it('não deixa o número passar dentro do nome da rua', () => {
    const parse = (rua: string) =>
      ListingPublic.safeParse({ ...full, localizacao: { nivel: 'rua', ...place, rua } }).success;
    expect(parse('Rua 7 de Setembro')).toBe(true);
    for (const rua of ['Rua Laura, 120', 'Rua Laura nº 120', 'Rua Laura, n. 120']) {
      expect(parse(rua)).toBe(false);
    }
  });

  it('é estrito também em fotos, ponto e corretor', () => {
    const parse = (patch: object) => ListingPublic.safeParse({ ...full, ...patch }).success;
    expect(parse({ fotos: [{ ...photo, r2Key: 'org/a1/f1' }] })).toBe(false);
    expect(parse({ localizacao: { ...approximate, ponto: { ...place.ponto, alt: 1 } } })).toBe(
      false,
    );
    expect(parse({ corretor: { ...full.corretor, telefone: '11912345678' } })).toBe(false);
  });

  it('um registro privado nunca passa como público', () => {
    expect(ListingPublic.safeParse({ ...full, geomPublica: place.ponto }).success).toBe(false);
  });

  it('vendido e alugado saem sem preço nem valores (D21)', () => {
    const sold = { ...full, status: 'vendido', preco: null, condominio: null, iptuAnual: null };
    expect(ListingPublic.safeParse(sold).success).toBe(true);
    expect(ListingPublic.safeParse({ ...sold, preco: 465000 }).success).toBe(false);
    expect(ListingPublic.safeParse({ ...sold, condominio: 620 }).success).toBe(false);
    expect(ListingPublic.safeParse({ ...sold, status: 'alugado' }).success).toBe(false);
    expect(ListingPublic.safeParse({ ...full, preco: null }).success).toBe(false);
  });

  it('não expõe rascunho nem pausado', () => {
    for (const status of ['rascunho', 'pausado']) {
      expect(ListingCard.safeParse({ ...card, status }).success).toBe(false);
    }
  });

  it('recorta o card da ficha', () => {
    expect(ListingCard.parse(toListingCard(ListingPublic.parse(full)))).toEqual(card);
  });
});

const draft = ListingPrivate.parse({
  id: 'a1',
  orgId: 'org1',
  responsavelId: 'u1',
  codigo: 'MTA1',
  slug: 'rascunho-a1',
  status: 'rascunho',
  finalidade: 'venda',
  tipo: 'apartamento',
  titulo: 'Apartamento no Centro',
  descricao: null,
  preco: 465000,
  condominio: null,
  iptuAnual: null,
  areaUtil: 68,
  areaTotal: null,
  quartos: 2,
  suites: 1,
  banheiros: 2,
  vagas: 1,
  ano: null,
  aceitaPet: null,
  mobiliado: null,
  caracteristicas: [],
  tourUrl: null,
  cep: '09015-000',
  rua: 'Rua Monte Casseros',
  numero: '100',
  complemento: null,
  bairro: 'Centro',
  cidade: 'Santo André',
  codigoIbge: '3547809',
  geom: { lat: -23.6559, lon: -46.5295 },
  nivelLocalizacao: 'aproximada',
  buildingRef: null,
  andar: 4,
  pavimentos: 6,
  geomPublica: null,
  origemImport: null,
  publicadoEm: null,
  confirmadoEm: null,
  alertaDisponibilidadeEm: null,
  vendidoEm: null,
  excluidoEm: null,
  criadoEm: '2026-12-01T12:00:00Z',
  atualizadoEm: '2026-12-01T12:00:00Z',
});

describe('validação de publicação (RF-42)', () => {
  const fields = (listing: typeof draft) => checkPublish(listing, 5).erros.map((e) => e.campo);

  it('aprova o imóvel completo', () => {
    expect(checkPublish(draft, 5)).toEqual({ ok: true, erros: [], avisos: [] });
  });

  it('menos de 5 fotos avisa sem bloquear', () => {
    const result = checkPublish(draft, 4);
    expect(result.ok).toBe(true);
    expect(result.avisos.map((a) => a.campo)).toEqual(['fotos']);
  });

  it.each([
    ['curto', 'a'.repeat(9), false],
    ['mínimo', 'a'.repeat(10), true],
    ['máximo', 'a'.repeat(100), true],
    ['longo', 'a'.repeat(101), false],
    ['só espaços', ' '.repeat(20), false],
  ])('título %s', (_, titulo, ok) => {
    expect(checkPublish({ ...draft, titulo }, 5).ok).toBe(ok);
  });

  it('exige preço, área e endereço no Brasil, tudo de uma vez', () => {
    const empty = { ...draft, preco: null, areaUtil: null, geom: { lat: 48.8, lon: 2.3 } };
    expect(fields({ ...empty, codigoIbge: null })).toEqual([
      'preco',
      'areaUtil',
      'codigoIbge',
      'geom',
    ]);
  });

  it('aceita terreno só com área total', () => {
    expect(fields({ ...draft, tipo: 'terreno', areaUtil: null, areaTotal: 250 })).toEqual([]);
  });

  it('confere descrição, suítes e andar', () => {
    const bad = { ...draft, descricao: 'x'.repeat(601), suites: 3, andar: 7 };
    expect(fields(bad)).toEqual(['descricao', 'suites', 'andar']);
  });

  it('o rascunho recusa preço zero, área zero e ponto fora do Brasil', () => {
    for (const patch of [{ preco: 0 }, { areaUtil: 0 }, { geom: { lat: 0, lon: 0 } }]) {
      expect(ListingPrivate.safeParse({ ...draft, ...patch }).success).toBe(false);
    }
  });

  it('normaliza o CEP', () => {
    expect(draft.cep).toBe('09015000');
  });
});

describe('entorno (RF-31)', () => {
  const item = (categoria: string, distanciaM: number) => ({
    categoria,
    nome: 'Estação Prefeito Celso Daniel',
    distanciaM,
    minutosAPe: walkingMinutes(distanciaM),
  });

  it('no nível exato aceita distância real e até 6 categorias', () => {
    expect(nearbyListFor('exata').safeParse([item('estacao', 422)]).success).toBe(true);
  });

  it('fora do nível exato exige múltiplos de 250 m e no máximo 3', () => {
    const schema = nearbyListFor('aproximada');
    expect(schema.safeParse([item('estacao', 500)]).success).toBe(true);
    expect(schema.safeParse([item('estacao', 422)]).success).toBe(false);
    // Tempo a pé calculado sobre a distância real também entregaria o ponto.
    expect(schema.safeParse([{ ...item('estacao', 500), minutosAPe: 7 }]).success).toBe(false);
    const four = ['estacao', 'escola', 'saude', 'mercado'].map((c) => item(c, 250));
    expect(schema.safeParse(four).success).toBe(false);
    expect(nearbyListFor('rua').safeParse([item('escola', 250), item('escola', 500)]).success).toBe(
      false,
    );
  });
});
