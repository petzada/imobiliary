// Visão pública de demonstração: os 8 imóveis do protótipo. RNF-20: este arquivo só tem o ponto
// publicado; a coordenada real dos níveis rua e aproximada não aparece aqui (ver `private.ts`).
import {
  APPROXIMATE_RADIUS_M,
  type BrokerProfilePublic,
  type Feature,
  type ListingPublic,
  type Nearby,
  type NearbyCategory,
  type OrgPublic,
  type PublicLocation,
  walkingMinutes,
} from '../../contracts';

export const DEMO_NOW = '2026-12-02T12:00:00-03:00';
export const DEMO_HOST = 'marina-toledo.imobiliary.com.br';
export const DEMO_PHONE = '11900000000';
/** Fotos do protótipo (`prototype/fotos`), a servir em `public/demo/fotos`. */
export const DEMO_PHOTO_BASE = '/demo/fotos';

const creci = { numero: '000000', uf: 'SP', tipo: 'F' } as const;

export const demoOrg: OrgPublic = {
  slug: 'marina-toledo',
  tipo: 'autonomo',
  nomeVitrine: 'Marina Toledo Imóveis (Exemplo)',
  logoUrl: null,
  creci,
  exemplo: true,
};

const broker = { nome: 'Marina Toledo', fotoUrl: null, creci };

export const demoBrokerProfile: BrokerProfilePublic = {
  ...broker,
  bio: 'Corretora de imóveis em Santo André desde 2011.',
  bairrosAtendidos: [
    'Jardim',
    'Centro',
    'Vila Bastos',
    'Vila Alpina',
    'Vila Alice',
    'Jardim Bela Vista',
    'Vila Assunção',
  ],
  telefone: DEMO_PHONE,
  email: 'contato@exemplo.com.br',
  redes: {},
};

const photos = (id: string, files: number[]): ListingPublic['fotos'] =>
  files.map((file, index) => {
    // Variantes como as do produto (320 e 800 em WebP); a maior é o original, de 1100 px.
    const url = `${DEMO_PHOTO_BASE}/f${String(file).padStart(2, '0')}`;
    return {
      id: `${id}-foto-${index + 1}`,
      largura: 1100,
      altura: 760,
      comodo: null,
      urls: { w320: `${url}-320.webp`, w800: `${url}-800.webp`, w1600: `${url}.jpg` },
    };
  });

const place = (bairro: string, lat: number, lon: number) => ({
  ponto: { lat, lon },
  bairro,
  cidade: 'Santo André',
  uf: 'SP' as const,
  codigoIbge: '3547809',
});
const exact = (
  bairro: string,
  rua: string,
  buildingRef: string,
  lat: number,
  lon: number,
): PublicLocation => ({ nivel: 'exata', ...place(bairro, lat, lon), rua, buildingRef });
const street = (bairro: string, rua: string, lat: number, lon: number): PublicLocation => ({
  nivel: 'rua',
  ...place(bairro, lat, lon),
  rua,
});
const approximate = (bairro: string, lat: number, lon: number): PublicLocation => ({
  nivel: 'aproximada',
  ...place(bairro, lat, lon),
  raioM: APPROXIMATE_RADIUS_M,
});

type Demo = Pick<
  ListingPublic,
  | 'finalidade'
  | 'tipo'
  | 'titulo'
  | 'descricao'
  | 'preco'
  | 'condominio'
  | 'iptuAnual'
  | 'areaUtil'
  | 'areaTotal'
  | 'quartos'
  | 'suites'
  | 'banheiros'
  | 'vagas'
  | 'andar'
  | 'pavimentos'
  | 'localizacao'
> & { caracteristicas: Feature[]; fotos: number[] } & Partial<
    Pick<ListingPublic, 'status' | 'aceitaPet' | 'mobiliado'>
  >;

const slugify = (title: string) =>
  title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function listing(id: string, day: number, data: Demo): ListingPublic {
  const fotos = photos(id, data.fotos);
  const date = `2026-11-${String(day).padStart(2, '0')}T12:00:00-03:00`;
  return {
    status: 'publicado',
    aceitaPet: null,
    mobiliado: null,
    ...data,
    id,
    codigo: `MT${id.toUpperCase()}`,
    slug: slugify(data.titulo),
    ano: null,
    tourUrl: null,
    fotos,
    capa: fotos[0] ?? null,
    corretor: broker,
    imobiliaria: null,
    publicadoEm: date,
    atualizadoEm: date,
  };
}

const apartment = { tipo: 'apartamento', areaTotal: null } as const;
const house = { condominio: null, andar: null } as const;

export const demoListings: readonly ListingPublic[] = [
  listing('a2', 28, {
    ...apartment,
    finalidade: 'venda',
    titulo: 'Apartamento com 3 suítes de frente para o Parque Celso Daniel',
    descricao:
      'Planta ampla com living integrado à varanda gourmet, vista aberta para o parque e luz da tarde nos quartos.',
    preco: 1480000,
    condominio: 1650,
    iptuAnual: 5040,
    areaUtil: 142,
    quartos: 3,
    suites: 3,
    banheiros: 4,
    vagas: 3,
    andar: 9,
    pavimentos: 12,
    aceitaPet: true,
    caracteristicas: ['varanda_gourmet', 'piscina', 'academia', 'portaria_24h', 'deposito'],
    fotos: [0, 12, 29, 25, 31],
    localizacao: exact(
      'Jardim',
      'Avenida Padre Manuel da Nóbrega',
      'demo-1361097355',
      -23.650547,
      -46.536006,
    ),
  }),
  listing('a1', 27, {
    ...apartment,
    finalidade: 'venda',
    titulo: 'Apartamento de 2 dormitórios perto do Paço Municipal',
    descricao:
      'Reformado em 2024, com cozinha planejada e suíte com armários. Tudo a pé no centro.',
    preco: 465000,
    condominio: 620,
    iptuAnual: 1320,
    areaUtil: 68,
    quartos: 2,
    suites: 1,
    banheiros: 2,
    vagas: 1,
    andar: 4,
    pavimentos: 6,
    caracteristicas: ['reformado', 'cozinha_planejada', 'elevador', 'bicicletario'],
    fotos: [8, 7, 1, 4, 10],
    localizacao: approximate('Centro', -23.65301, -46.528965),
  }),
  listing('a3', 25, {
    ...apartment,
    finalidade: 'locacao',
    titulo: 'Studio mobiliado para quem trabalha no centro',
    descricao:
      'Studio pronto para morar, com móveis novos, ar-condicionado e lavanderia compartilhada.',
    preco: 2300,
    condominio: 480,
    iptuAnual: 720,
    areaUtil: 34,
    quartos: 1,
    suites: 0,
    banheiros: 1,
    vagas: 0,
    andar: 7,
    pavimentos: 8,
    mobiliado: true,
    caracteristicas: ['ar_condicionado', 'lavanderia', 'dispensa_fiador'],
    fotos: [2, 18, 10],
    localizacao: street('Centro', 'Rua Coronel Fernando Prestes', -23.660516, -46.528442),
  }),
  listing('a4', 22, {
    ...apartment,
    finalidade: 'locacao',
    titulo: 'Apartamento de 3 dormitórios na Vila Bastos',
    descricao: 'Andar alto com vista para a serra, sala para dois ambientes e varanda.',
    preco: 3900,
    condominio: 890,
    iptuAnual: 1800,
    areaUtil: 92,
    quartos: 3,
    suites: 1,
    banheiros: 2,
    vagas: 2,
    andar: 11,
    pavimentos: 14,
    caracteristicas: ['andar_alto', 'varanda', 'salao_de_festas', 'playground'],
    fotos: [3, 1, 6, 4],
    localizacao: approximate('Vila Bastos', -23.658901, -46.531932),
  }),
  listing('h1', 20, {
    ...house,
    tipo: 'sobrado',
    finalidade: 'venda',
    titulo: 'Sobrado com 4 suítes, piscina e jardim',
    descricao:
      'Projeto contemporâneo com pé-direito duplo na sala, área gourmet integrada à piscina e suíte master com closet.',
    preco: 2350000,
    iptuAnual: 8280,
    areaUtil: 380,
    areaTotal: 450,
    quartos: 4,
    suites: 4,
    banheiros: 5,
    vagas: 4,
    pavimentos: 2,
    caracteristicas: ['piscina', 'area_gourmet', 'pe_direito_duplo', 'energia_solar', 'closet'],
    fotos: [23, 30, 22, 26, 28],
    localizacao: approximate('Vila Alpina', -23.650037, -46.540437),
  }),
  listing('h2', 18, {
    ...house,
    status: 'reservado',
    tipo: 'casa',
    finalidade: 'venda',
    titulo: 'Casa térrea de 3 dormitórios com quintal',
    descricao: 'Casa térrea em travessa sem saída, com quintal, edícula e garagem coberta.',
    preco: 720000,
    iptuAnual: 2520,
    areaUtil: 160,
    areaTotal: 250,
    quartos: 3,
    suites: 1,
    banheiros: 2,
    vagas: 2,
    pavimentos: 1,
    caracteristicas: ['quintal', 'edicula', 'rua_sem_saida', 'garagem_coberta'],
    fotos: [9, 20, 4, 1],
    localizacao: street('Vila Alice', 'Travessa João Rela', -23.663523, -46.542584),
  }),
  listing('h3', 15, {
    ...house,
    status: 'vendido',
    tipo: 'casa',
    finalidade: 'venda',
    titulo: 'Casa contemporânea com 3 suítes',
    descricao: 'Fachada em concreto e madeira, piscina com raia e sala integrada à cozinha.',
    preco: null,
    iptuAnual: null,
    areaUtil: 310,
    areaTotal: 369,
    quartos: 3,
    suites: 3,
    banheiros: 4,
    vagas: 3,
    pavimentos: 2,
    caracteristicas: ['piscina', 'automacao', 'aquecimento_solar', 'escritorio'],
    fotos: [19, 27, 26, 25],
    localizacao: approximate('Jardim Bela Vista', -23.665132, -46.536764),
  }),
  listing('h4', 12, {
    ...house,
    tipo: 'sobrado',
    finalidade: 'locacao',
    titulo: 'Sobrado de 2 dormitórios na Vila Assunção',
    descricao: 'Sobrado bem iluminado, com sala no térreo e dois dormitórios no andar de cima.',
    preco: 3200,
    iptuAnual: 1680,
    areaUtil: 110,
    areaTotal: 118,
    quartos: 2,
    suites: 0,
    banheiros: 2,
    vagas: 1,
    pavimentos: 2,
    aceitaPet: true,
    caracteristicas: ['quintal', 'lavanderia'],
    fotos: [15, 31, 6, 10],
    localizacao: exact('Vila Assunção', 'Rua Riachuelo', 'demo-1356456015', -23.670922, -46.529215),
  }),
];

const near = (categoria: NearbyCategory, nome: string, distanciaM: number): Nearby => ({
  categoria,
  nome,
  distanciaM,
  minutosAPe: walkingMinutes(distanciaM),
});
const STATION = 'Estação Santo André-Prefeito Celso Daniel';
const HOSPITAL = 'Hospital e Maternidade Beneficência Portuguesa';

/** Já arredondado pelo nível (RF-31): fora do exato, múltiplos de 250 m e 3 categorias. */
export const demoNearby: Readonly<Record<string, readonly Nearby[]>> = {
  a2: [
    near('parque', 'Parque Celso Daniel', 374),
    near('escola', 'Universidade Federal do ABC - Unidade Tamanduatehy', 739),
    near('estacao', STATION, 810),
    near('saude', HOSPITAL, 1122),
    near('shopping', 'Shopping Lar ABC', 3010),
  ],
  a1: [
    near('escola', 'Faculdade Estácio de Santo André', 250),
    near('parque', 'Praça Costante Rocco', 250),
    near('estacao', STATION, 500),
  ],
  a3: [
    near('saude', 'Hospital Coração de Jesus', 250),
    near('parque', 'Praça Costante Rocco', 250),
    near('escola', 'Anhanguera', 500),
  ],
  a4: [
    near('saude', HOSPITAL, 250),
    near('parque', 'Praça Presidente Kennedy', 250),
    near('escola', 'Faculdade Estácio de Santo André', 750),
  ],
  h1: [
    near('parque', 'Largo São Francisco', 250),
    near('escola', 'Universidade Federal do ABC - Unidade Tamanduatehy', 1250),
    near('saude', HOSPITAL, 1250),
  ],
  h2: [
    near('parque', 'Praça Volta Redonda', 250),
    near('saude', HOSPITAL, 1000),
    near('escola', 'Faculdade Estácio de Santo André', 1500),
  ],
  h3: [
    near('parque', 'Praça Paulo Afonso', 250),
    near('saude', HOSPITAL, 1000),
    near('escola', 'Faculdade Anhanguera', 1250),
  ],
  h4: [
    near('parque', 'Praça Flavio Castravelle', 233),
    near('escola', 'Faculdade Anhanguera', 351),
    near('saude', 'Hospital Brasil', 361),
    near('shopping', 'Shopping Lar ABC', 1190),
    near('estacao', STATION, 2071),
  ],
};
