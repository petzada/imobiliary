// Imóveis aleatórios no ABC paulista, determinísticos por semente: imobiliária com 3 corretores,
// carteiras de 200 e 2.000 imóveis (performance do mapa) e o gerador do teste de carga (E20-10).
// Sem banco e sem APIs de Node: importável em qualquer teste. Tudo é fictício.
import {
  APPROXIMATE_RADIUS_M,
  type Feature,
  type ListingCard,
  type ListingPrivate,
  type ListingStatus,
  type ListingType,
  type LocationLevel,
  type Purpose,
  type VisitPeriod,
} from '@imobiliary/shared/contracts';
import { LISTING_TYPE_LABELS } from '@imobiliary/shared/format';
import type { FixtureOrg, FixtureUser } from './types';

export const FIXTURE_SEED = 2026;
/** Todo id de fixture começa assim: é o que a limpeza apaga. */
export const FIXTURE_ID_PREFIX = 'fix-';
/** Relógio padrão das fixtures. Passe `agora` para datas relativas a hoje. */
export const FIXTURE_NOW = new Date('2026-12-02T12:00:00-03:00');

type Neighborhood = readonly [nome: string, lat: number, lon: number];
interface City {
  cidade: string;
  codigoIbge: string;
  peso: number;
  bairros: readonly Neighborhood[];
}

/** Centros aproximados: servem para espalhar pontos, não como dado geográfico. */
export const ABC_CITIES: readonly City[] = [
  {
    cidade: 'Santo André',
    codigoIbge: '3547809',
    peso: 35,
    bairros: [
      ['Centro', -23.6579, -46.5264],
      ['Jardim', -23.6485, -46.537],
      ['Vila Bastos', -23.6594, -46.5341],
      ['Vila Assunção', -23.6714, -46.5268],
      ['Campestre', -23.6404, -46.5455],
      ['Vila Pires', -23.6781, -46.5098],
    ],
  },
  {
    cidade: 'São Bernardo do Campo',
    codigoIbge: '3548708',
    peso: 30,
    bairros: [
      ['Centro', -23.7, -46.55],
      ['Rudge Ramos', -23.6591, -46.5683],
      ['Baeta Neves', -23.705, -46.54],
    ],
  },
  {
    cidade: 'São Caetano do Sul',
    codigoIbge: '3548807',
    peso: 12,
    bairros: [
      ['Centro', -23.615, -46.572],
      ['Santa Paula', -23.625, -46.555],
    ],
  },
  {
    cidade: 'Diadema',
    codigoIbge: '3513801',
    peso: 10,
    bairros: [['Centro', -23.6861, -46.6205]],
  },
  { cidade: 'Mauá', codigoIbge: '3529401', peso: 9, bairros: [['Centro', -23.6677, -46.4613]] },
  {
    cidade: 'Ribeirão Pires',
    codigoIbge: '3543303',
    peso: 3,
    bairros: [['Centro', -23.7107, -46.4136]],
  },
  {
    cidade: 'Rio Grande da Serra',
    codigoIbge: '3544103',
    peso: 1,
    bairros: [['Centro', -23.7444, -46.3977]],
  },
];

/** Retângulo que contém todos os pontos gerados. */
export const ABC_BBOX = { oeste: -46.63, sul: -23.76, leste: -46.38, norte: -23.6 };
const SPREAD = 0.006;

/** mulberry32 semeado por um hash (FNV-1a) do texto: mesma semente, mesma sequência. */
function randomizer(seed: string) {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const pick = <T>(list: readonly T[]) => list[int(0, list.length - 1)]!;
  const weighted = <T>(options: readonly (readonly [T, number])[]) => {
    let left = next() * options.reduce((sum, [, weight]) => sum + weight, 0);
    return (options.find(([, weight]) => (left -= weight) < 0) ?? options[0]!)[0];
  };
  return { next, int, pick, weighted };
}
type Random = ReturnType<typeof randomizer>;

export const slugify = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const TYPES: readonly (readonly [ListingType, number])[] = [
  ['apartamento', 55],
  ['casa', 20],
  ['sobrado', 15],
  ['comercial', 6],
  ['terreno', 4],
];
const LEVELS: readonly (readonly [LocationLevel, number])[] = [
  ['aproximada', 60],
  ['rua', 25],
  ['exata', 15],
];
const MIXED_STATUS: readonly (readonly [ListingStatus | 'fechado', number])[] = [
  ['publicado', 70],
  ['reservado', 8],
  ['fechado', 8],
  ['rascunho', 8],
  ['pausado', 6],
];
const FEATURES: Record<ListingType, readonly Feature[]> = {
  apartamento: ['varanda', 'elevador', 'piscina', 'academia', 'portaria_24h', 'salao_de_festas'],
  casa: ['quintal', 'churrasqueira', 'piscina', 'edicula', 'garagem_coberta', 'escritorio'],
  sobrado: ['quintal', 'area_gourmet', 'closet', 'energia_solar', 'garagem_coberta'],
  comercial: ['ar_condicionado', 'acessibilidade', 'elevador', 'deposito'],
  terreno: ['condominio_fechado', 'rua_sem_saida', 'vista_livre'],
};
const STREETS = ['das Acácias', 'dos Ipês', 'das Palmeiras', 'dos Manacás', 'das Hortênsias'];

function dimensions(random: Random, tipo: ListingType) {
  const none = { quartos: 0, suites: 0, banheiros: 0, vagas: 0, andar: null, pavimentos: null };
  if (tipo === 'terreno') return { ...none, areaUtil: null, areaTotal: random.int(125, 1000) };
  if (tipo === 'comercial') {
    const areaUtil = random.int(25, 400);
    const rooms = { banheiros: random.int(1, 4), vagas: random.int(0, 6) };
    return { ...none, ...rooms, areaUtil, areaTotal: null, pavimentos: random.int(1, 3) };
  }
  const apartment = tipo === 'apartamento';
  const areaUtil = apartment ? random.int(32, 180) : random.int(70, 350);
  const quartos = Math.min(4, Math.max(1, Math.round(areaUtil / 40) + random.int(0, 1)));
  const suites = random.int(0, Math.min(quartos, areaUtil > 90 ? 3 : 1));
  const pavimentos = apartment ? random.int(4, 25) : tipo === 'sobrado' ? 2 : 1;
  return {
    areaUtil,
    areaTotal: apartment ? null : areaUtil + random.int(10, 200),
    quartos,
    suites,
    banheiros: Math.max(1, suites + random.int(0, 2)),
    vagas: random.int(0, apartment ? 2 : 4),
    andar: apartment ? random.int(1, pavimentos) : null,
    pavimentos,
  };
}

interface ListingContext {
  random: Random;
  orgId: string;
  responsavelId: string;
  numero: number;
  variados: boolean;
  agora: Date;
}

function randomListing({ random, numero, variados, agora, ...owner }: ListingContext) {
  const city = random.weighted(ABC_CITIES.map((item) => [item, item.peso] as const));
  const [bairro, lat, lon] = random.pick(city.bairros);
  const jitter = (center: number) =>
    Math.round((center + (random.next() * 2 - 1) * SPREAD) * 1e6) / 1e6;
  const tipo = random.weighted(TYPES);
  const drawn = variados ? random.weighted(MIXED_STATUS) : 'publicado';
  const finalidade: Purpose = tipo === 'terreno' || random.next() < 0.7 ? 'venda' : 'locacao';
  const status: ListingStatus =
    drawn === 'fechado' ? (finalidade === 'venda' ? 'vendido' : 'alugado') : drawn;
  const size = dimensions(random, tipo);
  const area = size.areaUtil ?? size.areaTotal ?? 100;
  const sale = finalidade === 'venda';
  const preco = sale
    ? Math.round((area * random.int(4500, 9500)) / 1000) * 1000
    : Math.round((area * random.int(22, 48)) / 50) * 50;
  const rooms = size.quartos
    ? ` de ${size.quartos} ${size.quartos === 1 ? 'dormitório' : 'dormitórios'}`
    : ` de ${area} m²`;
  const titulo = `${LISTING_TYPE_LABELS[tipo]}${rooms} em ${bairro} (Exemplo)`;
  const nivelLocalizacao = random.weighted(LEVELS);
  const id = `${owner.orgId}-i${numero}`;

  const day = 86_400_000;
  // Vendido e alugado ficam na vitrine por 30 dias: fecha há menos de 20.
  const age = status === 'vendido' || status === 'alugado' ? random.int(21, 80) : random.int(1, 80);
  const published = new Date(agora.getTime() - age * day - random.int(0, 86_399) * 1000);
  const closed =
    status === 'vendido' || status === 'alugado'
      ? new Date(agora.getTime() - random.int(1, 19) * day)
      : null;
  const publishedAt = status === 'rascunho' ? null : published.toISOString();
  const available = FEATURES[tipo].filter(() => random.next() < 0.35);

  const listing: ListingPrivate = {
    id,
    ...owner,
    codigo: `EX${String(numero).padStart(6, '0')}`,
    slug: slugify(titulo),
    status,
    finalidade,
    tipo,
    titulo,
    descricao: 'Imóvel fictício, gerado para demonstração e testes.',
    preco,
    condominio: tipo === 'apartamento' ? random.int(30, 180) * 10 : null,
    iptuAnual: Math.round((preco * (sale ? 0.004 : 0.6)) / 10) * 10,
    ...size,
    ano: random.next() < 0.5 ? random.int(1975, 2025) : null,
    aceitaPet: random.pick([true, false, null]),
    mobiliado: finalidade === 'locacao' ? random.next() < 0.3 : null,
    caracteristicas: available,
    tourUrl: null,
    cep: null,
    rua: `Rua ${random.pick(STREETS)} (Exemplo)`,
    numero: String(random.int(1, 999)),
    complemento: null,
    bairro,
    cidade: city.cidade,
    codigoIbge: city.codigoIbge,
    geom: { lat: jitter(lat), lon: jitter(lon) },
    nivelLocalizacao,
    buildingRef: nivelLocalizacao === 'exata' ? `fixture-${id}` : null,
    geomPublica: null,
    origemImport: null,
    publicadoEm: publishedAt,
    confirmadoEm: publishedAt,
    alertaDisponibilidadeEm: null,
    vendidoEm: closed?.toISOString() ?? null,
    excluidoEm: null,
    criadoEm: new Date(published.getTime() - day).toISOString(),
    atualizadoEm: (closed ?? published).toISOString(),
  };
  return listing;
}

export interface FixtureOptions {
  /** Distingue a organização: vira o id `fix-{chave}` e o slug. */
  chave: string;
  imoveis: number;
  /** Além do dono. Com 0, a conta é de corretor autônomo. */
  corretores?: number;
  /** `variados` inclui rascunho, pausado, reservado e vendido/alugado. */
  status?: 'publicados' | 'variados';
  semente?: number;
  agora?: Date;
  /** Linhas de foto por imóvel (sem arquivo no armazenamento). */
  fotos?: number;
  nome?: string;
  slug?: string;
}

const BROKERS = ['Carla', 'Diego', 'Elisa', 'Fábio', 'Gisele', 'Heitor'];

export function fixtureOrg({
  chave,
  imoveis,
  corretores = 0,
  status = 'publicados',
  semente = FIXTURE_SEED,
  agora = FIXTURE_NOW,
  fotos = 1,
  nome = `Carteira ${chave} (Exemplo)`,
  slug = `${chave}-exemplo`,
}: FixtureOptions): FixtureOrg {
  const random = randomizer(`${semente}:${chave}`);
  const id = `${FIXTURE_ID_PREFIX}${chave}`;
  const tipo = corretores > 0 ? 'imobiliaria' : 'autonomo';
  const creci = { numero: '000001', uf: 'SP', tipo: tipo === 'autonomo' ? 'F' : 'J' } as const;
  const users: FixtureUser[] = Array.from({ length: corretores + 1 }, (_, i) => ({
    id: `${id}-u${i}`,
    nome: `${BROKERS[i % BROKERS.length]} Exemplo`,
    email: `pessoa${i}.${chave}@exemplo.test`,
    telefone: `119000001${String(i).padStart(2, '0')}`,
    creci: { numero: '000001', uf: 'SP', tipo: 'F' },
  }));
  const brokers = corretores > 0 ? users.slice(1) : users;
  const listings = Array.from({ length: imoveis }, (_, i) =>
    randomListing({
      random,
      orgId: id,
      responsavelId: brokers[i % brokers.length]!.id,
      numero: i + 1,
      variados: status === 'variados',
      agora,
    }),
  );

  // Dois contatos por corretor, o primeiro com visita pedida.
  const open = listings.filter((item) => item.status === 'publicado');
  const contacts = corretores > 0 ? brokers.length * 2 : 0;
  const leads: FixtureOrg['leads'] = [];
  const leadEvents: FixtureOrg['leadEvents'] = [];
  const visits: FixtureOrg['visits'] = [];
  for (let i = 0; i < contacts && open.length > 0; i++) {
    const broker = brokers[i % brokers.length]!;
    const own = open.filter((item) => item.responsavelId === broker.id);
    const listing = random.pick(own.length > 0 ? own : open);
    const visiting = i < brokers.length;
    const criadoEm = new Date(agora.getTime() - random.int(1, 240) * 3_600_000);
    const leadId = `${id}-l${i + 1}`;
    leads.push({
      id: leadId,
      listingId: listing.id,
      nome: `Visitante ${i + 1} Exemplo`,
      telefone: `119000002${String(i).padStart(2, '0')}`,
      email: `visitante${i + 1}.${chave}@exemplo.test`,
      origem: visiting ? 'visita' : 'whatsapp',
      status: visiting ? 'visita_marcada' : 'novo',
      atribuidoA: broker.id,
      consentimentoTextoVersao: visiting ? 'v1' : null,
      utm: { source: 'exemplo' },
      criadoEm,
    });
    leadEvents.push({ leadId, tipo: 'criacao', criadoEm });
    if (!visiting) continue;
    const date = new Date(agora.getTime() + random.int(1, 10) * 86_400_000);
    visits.push({
      id: `${id}-v${i + 1}`,
      leadId,
      listingId: listing.id,
      data: date.toISOString().slice(0, 10),
      periodo: random.pick<VisitPeriod>(['manha', 'tarde', 'noite']),
      status: 'solicitada',
    });
  }

  return {
    organization: {
      id,
      tipo,
      nome,
      nomeVitrine: nome,
      slug,
      creci,
      creciValidadoEm: agora,
      statusConta: 'ativa',
      testeTerminaEm: null,
    },
    users,
    memberships: users.map((user, i) => ({
      id: `${user.id}-m`,
      userId: user.id,
      papel: i === 0 ? 'owner' : 'corretor',
    })),
    listings,
    photos: listings.flatMap((listing) =>
      Array.from({ length: fotos }, (_, ordem) => ({
        id: `${listing.id}-f${ordem + 1}`,
        listingId: listing.id,
        r2Key: `fixture/${listing.id}/f${ordem + 1}`,
        ordem,
        capa: ordem === 0,
        largura: 1100,
        altura: 760,
        bytes: null,
        tipoMime: 'image/jpeg' as const,
      })),
    ),
    leads,
    leadEvents,
    visits,
  };
}

type Overrides = Omit<Partial<FixtureOptions>, 'chave'>;

/** Imobiliária com dono e 3 corretores, 200 imóveis em estados variados, leads e visitas. */
export const brokerageFixture = (options: Overrides = {}) =>
  fixtureOrg({
    chave: 'imobiliaria',
    nome: 'Imobiliária Horizonte (Exemplo)',
    slug: 'imobiliaria-exemplo',
    imoveis: 200,
    corretores: 3,
    status: 'variados',
    ...options,
  });

/** Uma carteira com `imoveis` publicados: use 200 e 2.000 na performance do mapa. */
export const abcFixture = (imoveis: 200 | 2000 | (number & {}), options: Overrides = {}) =>
  fixtureOrg({ chave: `abc-${imoveis}`, imoveis, ...options });

/**
 * Teste de carga (E20-10: 3.000 organizações, 150 mil imóveis). Gera uma organização por vez, para
 * não segurar tudo na memória: passe direto para `insertFixtures`.
 */
export function* loadFixtures({
  organizacoes = 3000,
  imoveis = 150_000,
  ...options
}: Omit<Overrides, 'imoveis'> & { organizacoes?: number; imoveis?: number } = {}) {
  const base = Math.floor(imoveis / organizacoes);
  for (let i = 0; i < organizacoes; i++) {
    yield fixtureOrg({
      chave: `carga-${String(i + 1).padStart(5, '0')}`,
      imoveis: base + (i < imoveis % organizacoes ? 1 : 0),
      ...options,
    });
  }
}

/**
 * Cards prontos para o mapa, sem banco. O ponto gerado, que é fictício, faz o papel do publicado:
 * não copie este atalho para dados reais, em que o ponto público vem de `listing_public`.
 */
export function fixtureCards({ listings }: FixtureOrg): ListingCard[] {
  return listings.flatMap((item) => {
    const { status, geom, publicadoEm } = item;
    if (status === 'rascunho' || status === 'pausado' || !geom || !publicadoEm) return [];
    const place = {
      ponto: geom,
      bairro: item.bairro!,
      cidade: item.cidade!,
      uf: 'SP' as const,
      codigoIbge: item.codigoIbge!,
    };
    const rua = item.rua!;
    const gone = status === 'vendido' || status === 'alugado';
    return [
      {
        id: item.id,
        codigo: item.codigo,
        slug: item.slug,
        status,
        finalidade: item.finalidade!,
        tipo: item.tipo!,
        titulo: item.titulo!,
        preco: gone ? null : item.preco,
        areaUtil: item.areaUtil,
        areaTotal: item.areaTotal,
        quartos: item.quartos!,
        vagas: item.vagas!,
        pavimentos: item.pavimentos,
        localizacao:
          item.nivelLocalizacao === 'exata'
            ? { nivel: 'exata', ...place, rua, buildingRef: item.buildingRef }
            : item.nivelLocalizacao === 'rua'
              ? { nivel: 'rua', ...place, rua }
              : { nivel: 'aproximada', ...place, raioM: APPROXIMATE_RADIUS_M },
        capa: null,
        publicadoEm,
        atualizadoEm: item.atualizadoEm,
      },
    ];
  });
}
