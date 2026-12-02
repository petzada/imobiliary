// Rótulos pt-BR dos enums. `Record<Enum, string>` faz o compilador cobrar valor novo.
import type { LeadOrigin, LeadStatus, VisitPeriod, VisitStatus } from '../contracts/lead';
import type {
  Feature,
  ListingStatus,
  ListingType,
  LocationLevel,
  Purpose,
} from '../contracts/listing';
import type { NearbyCategory } from '../contracts/nearby';
import type { MemberRole } from '../contracts/org';
import type { PhotoQualityFlag, RoomType } from '../contracts/photo';
import type { SortOrder } from '../contracts/filters';

export const PURPOSE_LABELS: Record<Purpose, string> = { venda: 'Venda', locacao: 'Locação' };

export const LISTING_TYPE_LABELS: Record<ListingType, string> = {
  apartamento: 'Apartamento',
  casa: 'Casa',
  sobrado: 'Sobrado',
  terreno: 'Terreno',
  comercial: 'Comercial',
};

export const LISTING_STATUS_LABELS: Record<ListingStatus, string> = {
  rascunho: 'Rascunho',
  publicado: 'Publicado',
  pausado: 'Pausado',
  reservado: 'Reservado',
  vendido: 'Vendido',
  alugado: 'Alugado',
};

export const LOCATION_LEVEL_LABELS: Record<LocationLevel, string> = {
  exata: 'Exata',
  rua: 'Rua',
  aproximada: 'Aproximada',
};

export const FEATURE_LABELS: Record<Feature, string> = {
  varanda: 'Varanda',
  varanda_gourmet: 'Varanda gourmet',
  area_gourmet: 'Área gourmet',
  churrasqueira: 'Churrasqueira',
  piscina: 'Piscina',
  academia: 'Academia',
  salao_de_festas: 'Salão de festas',
  playground: 'Playground',
  quadra: 'Quadra',
  sauna: 'Sauna',
  portaria_24h: 'Portaria 24 h',
  condominio_fechado: 'Condomínio fechado',
  elevador: 'Elevador',
  acessibilidade: 'Acessibilidade',
  deposito: 'Depósito',
  bicicletario: 'Bicicletário',
  lavanderia: 'Lavanderia',
  cozinha_planejada: 'Cozinha planejada',
  armarios_planejados: 'Armários planejados',
  closet: 'Closet',
  escritorio: 'Escritório',
  ar_condicionado: 'Ar-condicionado',
  automacao: 'Automação',
  energia_solar: 'Energia solar',
  aquecimento_solar: 'Aquecimento solar',
  pe_direito_duplo: 'Pé-direito duplo',
  quintal: 'Quintal',
  edicula: 'Edícula',
  garagem_coberta: 'Garagem coberta',
  rua_sem_saida: 'Rua sem saída',
  andar_alto: 'Andar alto',
  vista_livre: 'Vista livre',
  reformado: 'Reformado',
  dispensa_fiador: 'Sem fiador',
};

export const ROOM_LABELS: Record<RoomType, string> = {
  fachada: 'Fachada',
  sala: 'Sala',
  cozinha: 'Cozinha',
  quarto: 'Quarto',
  suite: 'Suíte',
  banheiro: 'Banheiro',
  varanda: 'Varanda',
  area_gourmet: 'Área gourmet',
  area_servico: 'Área de serviço',
  escritorio: 'Escritório',
  garagem: 'Garagem',
  quintal: 'Quintal',
  piscina: 'Piscina',
  area_lazer: 'Área de lazer',
  vista: 'Vista',
  planta: 'Planta',
  outro: 'Outro',
};

export const PHOTO_QUALITY_LABELS: Record<PhotoQualityFlag, string> = {
  escura: 'Escura',
  tremida: 'Tremida',
  torta: 'Torta',
  duplicada: 'Duplicada',
};

export const LEAD_ORIGIN_LABELS: Record<LeadOrigin, string> = {
  whatsapp: 'WhatsApp',
  visita: 'Pedido de visita',
  localizacao: 'Localização exata',
};

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  novo: 'Novo',
  em_atendimento: 'Em atendimento',
  visita_marcada: 'Visita marcada',
  perdido: 'Perdido',
  fechado: 'Fechado',
};

export const VISIT_STATUS_LABELS: Record<VisitStatus, string> = {
  solicitada: 'Solicitada',
  agendada: 'Aguardando confirmação',
  confirmada: 'Confirmada',
  cancelada: 'Cancelada',
  realizada: 'Realizada',
};

export const VISIT_PERIOD_LABELS: Record<VisitPeriod, string> = {
  manha: 'Manhã',
  tarde: 'Tarde',
  noite: 'Noite',
};

export const NEARBY_LABELS: Record<NearbyCategory, string> = {
  estacao: 'Estação',
  escola: 'Escola',
  saude: 'Saúde',
  mercado: 'Mercado',
  parque: 'Parque',
  shopping: 'Shopping',
};

export const MEMBER_ROLE_LABELS: Record<MemberRole, string> = {
  owner: 'Dono',
  admin: 'Administrador',
  corretor: 'Corretor',
  assistente: 'Assistente',
};

export const SORT_LABELS: Record<SortOrder, string> = {
  relevancia: 'Relevância',
  preco_asc: 'Menor preço',
  preco_desc: 'Maior preço',
  area_asc: 'Menor área',
  area_desc: 'Maior área',
};
