// Visão do painel de demonstração: coordenadas reais (centroides do OSM usados no protótipo) e
// pessoas fictícias. Nunca usar em resposta pública, exceto no desbloqueio.
import type {
  GeoPoint,
  LeadEvent,
  LeadSummary,
  ListingPrivate,
  PrivacyRequestItem,
  Org,
  PanelPhoto,
  User,
  VisitSummary,
} from '../../contracts';
import { DEMO_NOW, DEMO_PHONE, demoBrokerProfile, demoListings, demoOrg } from './public';

export const DEMO_ORG_ID = 'org-demo';
export const DEMO_USER_ID = 'user-demo';

export const demoUser: User = {
  id: DEMO_USER_ID,
  nome: demoBrokerProfile.nome,
  email: 'contato@exemplo.com.br',
  telefone: DEMO_PHONE,
  creci: { ...demoOrg.creci, tipo: 'F' },
  avatar: null,
  bio: demoBrokerProfile.bio,
  bairrosAtendidos: demoBrokerProfile.bairrosAtendidos,
  redes: {},
  avisoWhatsappOptin: true,
};

export const demoOrgPrivate: Org = {
  id: DEMO_ORG_ID,
  tipo: 'autonomo',
  nome: demoBrokerProfile.nome,
  nomeVitrine: demoOrg.nomeVitrine,
  slug: demoOrg.slug,
  creci: demoOrg.creci,
  creciValidadoEm: DEMO_NOW,
  logo: null,
  marcaDagua: false,
  regraLeads: 'responsavel',
  corretorVeCarteira: false,
  beta: false,
  planoId: null,
  statusConta: 'teste',
};

/** Só os níveis rua e aproximada; no nível exata o ponto publicado já é o real. */
const hidden: Record<string, GeoPoint> = {
  a1: { lat: -23.655945, lon: -46.529526 },
  a3: { lat: -23.659639, lon: -46.527811 },
  a4: { lat: -23.659791, lon: -46.534385 },
  h1: { lat: -23.651441, lon: -46.541093 },
  h2: { lat: -23.663055, lon: -46.542219 },
  h3: { lat: -23.664861, lon: -46.540036 },
};
const streets: Record<string, string> = {
  a1: 'Rua Monte Casseros',
  a4: 'Rua Laura',
  h1: 'Rua Marechal Hermes',
  h3: 'Rua Mário Barreto',
};

export const demoExactPoint = (id: string): GeoPoint | null =>
  hidden[id] ?? demoListings.find((item) => item.id === id)?.localizacao.ponto ?? null;

export const demoPrivateListings: readonly ListingPrivate[] = demoListings.map((item) => {
  const { localizacao } = item;
  return {
    id: item.id,
    orgId: DEMO_ORG_ID,
    responsavelId: DEMO_USER_ID,
    codigo: item.codigo,
    slug: item.slug,
    status: item.status,
    finalidade: item.finalidade,
    tipo: item.tipo,
    titulo: item.titulo,
    descricao: item.descricao,
    // O painel guarda o preço do vendido; só a visão pública o esconde.
    preco: item.preco ?? 1890000,
    condominio: item.condominio,
    iptuAnual: item.iptuAnual ?? 6480,
    areaUtil: item.areaUtil,
    areaTotal: item.areaTotal,
    quartos: item.quartos,
    suites: item.suites,
    banheiros: item.banheiros,
    vagas: item.vagas,
    ano: item.ano,
    aceitaPet: item.aceitaPet,
    mobiliado: item.mobiliado,
    caracteristicas: item.caracteristicas,
    tourUrl: item.tourUrl,
    cep: null,
    rua: localizacao.nivel === 'aproximada' ? (streets[item.id] ?? null) : localizacao.rua,
    numero: '100',
    complemento: null,
    bairro: localizacao.bairro,
    cidade: localizacao.cidade,
    codigoIbge: localizacao.codigoIbge,
    geom: demoExactPoint(item.id),
    nivelLocalizacao: localizacao.nivel,
    buildingRef: localizacao.nivel === 'exata' ? localizacao.buildingRef : null,
    andar: item.andar,
    pavimentos: item.pavimentos,
    geomPublica: localizacao.ponto,
    origemImport: null,
    publicadoEm: item.publicadoEm,
    confirmadoEm: item.publicadoEm,
    alertaDisponibilidadeEm: null,
    vendidoEm: item.status === 'vendido' ? item.atualizadoEm : null,
    excluidoEm: null,
    criadoEm: item.publicadoEm,
    atualizadoEm: item.atualizadoEm,
  };
});

export const demoPanelPhotos = (listingId: string): PanelPhoto[] =>
  (demoListings.find((item) => item.id === listingId)?.fotos ?? []).map((photo, index) => ({
    id: photo.id,
    listingId,
    r2Key: `demo/${listingId}/${photo.id}`,
    ordem: index,
    capa: index === 0,
    largura: photo.largura,
    altura: photo.altura,
    phash: null,
    comodoIa: null,
    comodoEditado: null,
    qualidadeFlags: [],
    status: 'pronta',
    urls: photo.urls,
  }));

const ref = (id: string) => {
  const item = demoListings.find((listing) => listing.id === id);
  return { id, codigo: item?.codigo ?? id, titulo: item?.titulo ?? null };
};

const lead = (
  id: string,
  listingId: string,
  data: Pick<LeadSummary, 'nome' | 'telefone' | 'origem' | 'status'>,
): LeadSummary => ({
  ...data,
  id,
  orgId: DEMO_ORG_ID,
  listingId,
  email: null,
  utm: { source: 'instagram' },
  consentimentoMarketing: false,
  consentimentoTextoVersao: data.origem === 'whatsapp' ? null : 'v1',
  atribuidoA: DEMO_USER_ID,
  criadoEm: '2026-12-01T15:30:00-03:00',
  imovel: ref(listingId),
  responsavelNome: demoBrokerProfile.nome,
});

export const demoLeads: readonly LeadSummary[] = [
  lead('lead-1', 'a1', { nome: null, telefone: null, origem: 'whatsapp', status: 'novo' }),
  lead('lead-2', 'h1', {
    nome: 'Ana Exemplo',
    telefone: '11900000001',
    origem: 'visita',
    status: 'visita_marcada',
  }),
  lead('lead-3', 'a4', {
    nome: 'Bruno Exemplo',
    telefone: '11900000002',
    origem: 'localizacao',
    status: 'em_atendimento',
  }),
];

export const demoVisits: readonly VisitSummary[] = [
  {
    id: 'visita-1',
    leadId: 'lead-2',
    listingId: 'h1',
    data: '2026-12-05',
    periodo: 'manha',
    horario: null,
    status: 'solicitada',
    imovel: ref('h1'),
    lead: { id: 'lead-2', nome: 'Ana Exemplo', telefone: '11900000001' },
  },
];

const privacyRequest = (
  id: string,
  tipo: PrivacyRequestItem['tipo'],
  leadId: string,
): PrivacyRequestItem => ({
  id,
  tipo,
  status: 'aberto',
  criadoEm: DEMO_NOW,
  prazoEm: '2026-12-17T12:00:00-03:00',
  resolvidoEm: null,
  leads: demoLeads.filter((item) => item.id === leadId),
});

export const demoPrivacyRequests: readonly PrivacyRequestItem[] = [
  privacyRequest('pedido-demo', 'exclusao', 'lead-2'),
  privacyRequest('pedido-demo-2', 'portabilidade', 'lead-3'),
];

export const demoLeadEvents = (leadId: string): LeadEvent[] => [
  { leadId, tipo: 'criacao', autorId: null, nota: null, criadoEm: '2026-12-01T15:30:00-03:00' },
];
