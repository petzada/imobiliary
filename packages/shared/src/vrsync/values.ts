// Do contrato do imóvel para os valores aceitos pelo VRSync
// (developers.grupozap.com/feeds/vrsync, consultado em 02/12/2026).
import type { Feature, ListingType, LocationLevel } from '../contracts/listing';
import type { Uf } from '../contracts/primitives';

/** RF-48: o que o portal mostra. O endereço completo vai sempre. */
export const DISPLAY_ADDRESS: Record<LocationLevel, 'All' | 'Street' | 'Neighborhood'> = {
  exata: 'All',
  rua: 'Street',
  aproximada: 'Neighborhood',
};

export const PROPERTY_TYPE: Record<ListingType, string> = {
  apartamento: 'Residential / Apartment',
  casa: 'Residential / Home',
  sobrado: 'Residential / Sobrado',
  terreno: 'Residential / Land Lot',
  comercial: 'Commercial / Business',
};

/** `null` = o VRSync não tem valor equivalente: melhor omitir que anunciar outra coisa. */
export const FEATURE: Record<Feature, string | null> = {
  varanda: 'Balcony',
  varanda_gourmet: 'Gourmet Balcony',
  area_gourmet: 'Gourmet Area',
  churrasqueira: 'BBQ',
  piscina: 'Pool',
  academia: 'Gym',
  salao_de_festas: 'Party Room',
  playground: 'Playground',
  quadra: 'Sports Court',
  sauna: 'Sauna',
  portaria_24h: 'Concierge 24h',
  condominio_fechado: null,
  elevador: 'Elevator',
  acessibilidade: 'Disabled Access',
  deposito: 'Warehouse',
  bicicletario: 'Bicycles Place',
  lavanderia: 'Laundry',
  cozinha_planejada: 'Kitchen Cabinets',
  armarios_planejados: 'Planned Furniture',
  closet: 'Closet',
  escritorio: 'Home Office',
  ar_condicionado: 'Cooling',
  automacao: null,
  energia_solar: 'Solar Energy',
  aquecimento_solar: null,
  pe_direito_duplo: 'High Ceiling Height',
  quintal: 'Backyard',
  edicula: 'Edicule',
  garagem_coberta: null,
  rua_sem_saida: null,
  andar_alto: null,
  vista_livre: null,
  reformado: null,
  dispensa_fiador: null,
};

export const STATE_NAME: Record<Uf, string> = {
  ...{ AC: 'Acre', AL: 'Alagoas', AM: 'Amazonas', AP: 'Amapá', BA: 'Bahia', CE: 'Ceará' },
  ...{ DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão' },
  ...{ MG: 'Minas Gerais', MS: 'Mato Grosso do Sul', MT: 'Mato Grosso', PA: 'Pará' },
  ...{ PB: 'Paraíba', PE: 'Pernambuco', PI: 'Piauí', PR: 'Paraná', RJ: 'Rio de Janeiro' },
  ...{ RN: 'Rio Grande do Norte', RO: 'Rondônia', RR: 'Roraima', RS: 'Rio Grande do Sul' },
  ...{ SC: 'Santa Catarina', SE: 'Sergipe', SP: 'São Paulo', TO: 'Tocantins' },
};

// O host vem logo depois do `//`: endereço com credenciais ou domínio parecido não casa.
const YOUTUBE =
  /^https?:\/\/(?:youtu\.be\/|(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|embed\/))([\w-]{11})(?![\w-])/i;
const MATTERPORT = /^https:\/\/my\.matterport\.com\/\S+$/i;

/**
 * O link de tour (RF-36) vira vídeo (só YouTube) ou `VirtualTourLink` (página só do tour, em
 * HTTPS; aqui, Matterport). Outros serviços ficam de fora.
 */
export function tourMedia(tourUrl: string | null): { video?: string; tour?: string } {
  const url = tourUrl?.trim() ?? '';
  if (MATTERPORT.test(url)) return { tour: url };
  const id = YOUTUBE.exec(url)?.[1];
  return id ? { video: `https://www.youtube.com/watch?v=${id}` } : {};
}
