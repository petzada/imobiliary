// Imóvel: registro privado e as duas visões públicas (PRD §11.1, §9.5, D3, D21, RNF-20).
import { z } from 'zod';

import { BrokerPublic } from './org';
import { PHOTO_MAX_PER_LISTING, PhotoPublic } from './photo';
import {
  Area,
  BrazilPoint,
  Cep,
  CodigoIbge,
  Count,
  CreciJ,
  GeoPoint,
  HttpUrl,
  Id,
  Money,
  Price,
  text,
  Timestamp,
  Uf,
} from './primitives';

export const TITLE_MIN = 10;
export const TITLE_MAX = 100;
export const DESCRIPTION_MAX = 600;
/** Rascunhos (inclusive importados) guardam textos maiores; publicar exige os limites acima. */
export const DRAFT_TITLE_MAX = 200;
export const DRAFT_DESCRIPTION_MAX = 5000;
export const MIN_PHOTOS_FOR_PORTALS = 5;
export const APPROXIMATE_RADIUS_M = 400;
export const SOLD_BADGE_DAYS = 30;
export const STALE_ALERT_DAYS = 60;
export const STALE_PAUSE_DAYS = 90;
export const TRASH_DAYS = 30;

export const ListingStatus = z.enum([
  'rascunho',
  'publicado',
  'pausado',
  'reservado',
  'vendido',
  'alugado',
]);
export type ListingStatus = z.infer<typeof ListingStatus>;
/** Rascunho e pausado nunca aparecem na vitrine. */
export const PublicListingStatus = ListingStatus.extract([
  'publicado',
  'reservado',
  'vendido',
  'alugado',
]);
export type PublicListingStatus = z.infer<typeof PublicListingStatus>;
export const Purpose = z.enum(['venda', 'locacao']);
export type Purpose = z.infer<typeof Purpose>;
export const ListingType = z.enum(['apartamento', 'casa', 'sobrado', 'terreno', 'comercial']);
export type ListingType = z.infer<typeof ListingType>;
export const LocationLevel = z.enum(['exata', 'rua', 'aproximada']);
export type LocationLevel = z.infer<typeof LocationLevel>;
export const DEFAULT_LOCATION_LEVEL: LocationLevel = 'aproximada';
export const ImportSource = z.enum(['xml', 'url', 'csv']);
export type ImportSource = z.infer<typeof ImportSource>;

/** Lista padronizada de características (RF-32). Pet e mobília têm campo próprio. */
export const Feature = z.enum([
  'varanda',
  'varanda_gourmet',
  'area_gourmet',
  'churrasqueira',
  'piscina',
  'academia',
  'salao_de_festas',
  'playground',
  'quadra',
  'sauna',
  'portaria_24h',
  'condominio_fechado',
  'elevador',
  'acessibilidade',
  'deposito',
  'bicicletario',
  'lavanderia',
  'cozinha_planejada',
  'armarios_planejados',
  'closet',
  'escritorio',
  'ar_condicionado',
  'automacao',
  'energia_solar',
  'aquecimento_solar',
  'pe_direito_duplo',
  'quintal',
  'edicula',
  'garagem_coberta',
  'rua_sem_saida',
  'andar_alto',
  'vista_livre',
  'reformado',
  'dispensa_fiador',
]);
export type Feature = z.infer<typeof Feature>;

const features = z
  .array(Feature)
  .refine((list) => new Set(list).size === list.length, 'Característica repetida');

/** Código curto do imóvel; sem hífen para a URL `/{slug}-{codigo}` não ficar ambígua. */
export const ListingCode = z.string().regex(/^[A-Z0-9]{1,16}$/, 'Código inválido');
export const ListingSlug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const bairro = text(80);
const cidade = text(80);
const rua = text(160);
const HOUSE_NUMBER = /(,|\bn[º°.]|\bn[uú]mero)\s*\d/i;
/** `Rua Laura, 120` tem número; `Rua 7 de Setembro` não. */
export const hasHouseNumber = (street: string): boolean => HOUSE_NUMBER.test(street);
const publicStreet = rua.refine((value) => !hasHouseNumber(value), 'A rua não pode ter número');
/** Id do prédio no Overture. Identifica o endereço: só sai no nível exata. */
const buildingRef = z.string().min(1).max(64);
const andar = z.int().min(-5).max(200);
const pavimentos = z.int().min(1).max(200);

/** Etapa "dados" do cadastro (RF-32, RF-40). Campo vazio é `null`. */
export const ListingDataFields = z.strictObject({
  finalidade: Purpose.nullable(),
  tipo: ListingType.nullable(),
  titulo: text(DRAFT_TITLE_MAX, 0).nullable(),
  descricao: text(DRAFT_DESCRIPTION_MAX, 0).nullable(),
  preco: Price.nullable(),
  condominio: Money.nullable(),
  iptuAnual: Money.nullable(),
  areaUtil: Area.nullable(),
  areaTotal: Area.nullable(),
  quartos: Count.nullable(),
  suites: Count.nullable(),
  banheiros: Count.nullable(),
  vagas: Count.nullable(),
  ano: z.int().min(1500).max(2100).nullable(),
  /** `null` = não informado. */
  aceitaPet: z.boolean().nullable(),
  mobiliado: z.boolean().nullable(),
  caracteristicas: features,
  tourUrl: HttpUrl.nullable(),
});
export type ListingDataFields = z.infer<typeof ListingDataFields>;

/** Etapa "localização" (RF-41). Dados privados: `geom` é a coordenada exata. */
export const ListingLocationFields = z.strictObject({
  cep: Cep.nullable(),
  rua: rua.nullable(),
  numero: text(20).nullable(),
  complemento: text(80).nullable(),
  bairro: bairro.nullable(),
  cidade: cidade.nullable(),
  codigoIbge: CodigoIbge.nullable(),
  geom: BrazilPoint.nullable(),
  nivelLocalizacao: LocationLevel,
  buildingRef: buildingRef.nullable(),
  andar: andar.nullable(),
  pavimentos: pavimentos.nullable(),
});
export type ListingLocationFields = z.infer<typeof ListingLocationFields>;

/** Registro completo. Só para a organização dona; nunca serializar em resposta pública. */
export const ListingPrivate = z.object({
  id: Id,
  orgId: Id,
  responsavelId: Id,
  codigo: ListingCode,
  slug: ListingSlug,
  status: ListingStatus,
  ...ListingDataFields.shape,
  ...ListingLocationFields.shape,
  geomPublica: GeoPoint.nullable(),
  origemImport: z.object({ fonte: ImportSource, idExterno: text(200) }).nullable(),
  publicadoEm: Timestamp.nullable(),
  confirmadoEm: Timestamp.nullable(),
  alertaDisponibilidadeEm: Timestamp.nullable(),
  vendidoEm: Timestamp.nullable(),
  excluidoEm: Timestamp.nullable(),
  criadoEm: Timestamp,
  atualizadoEm: Timestamp,
});
export type ListingPrivate = z.infer<typeof ListingPrivate>;

const place = {
  /** Ponto publicado (`geom_publica`): só coincide com o real no nível exata. */
  ponto: GeoPoint,
  bairro,
  cidade,
  uf: Uf,
  codigoIbge: CodigoIbge,
};

/** O formato muda com o nível: rua e prédio simplesmente não existem onde não podem sair. */
export const PublicLocation = z.discriminatedUnion('nivel', [
  z.strictObject({
    nivel: z.literal('exata'),
    ...place,
    rua: publicStreet,
    buildingRef: buildingRef.nullable(),
  }),
  z.strictObject({ nivel: z.literal('rua'), ...place, rua: publicStreet }),
  z.strictObject({
    nivel: z.literal('aproximada'),
    ...place,
    raioM: z.literal(APPROXIMATE_RADIUS_M),
  }),
]);
export type PublicLocation = z.infer<typeof PublicLocation>;

const cardShape = {
  id: Id,
  codigo: ListingCode,
  slug: ListingSlug,
  status: PublicListingStatus,
  finalidade: Purpose,
  tipo: ListingType,
  titulo: text(TITLE_MAX, TITLE_MIN),
  /** `null` quando vendido ou alugado (D21). */
  preco: Price.nullable(),
  areaUtil: Area.nullable(),
  areaTotal: Area.nullable(),
  quartos: Count,
  vagas: Count,
  /** Altura do volume destacado no mapa (RF-24). */
  pavimentos: pavimentos.nullable(),
  localizacao: PublicLocation,
  capa: PhotoPublic.nullable(),
  publicadoEm: Timestamp,
  atualizadoEm: Timestamp,
};

type CardRules = { status: PublicListingStatus; finalidade: Purpose; preco: number | null };
function checkCard(listing: CardRules, ctx: z.RefinementCtx) {
  const { status, finalidade, preco } = listing;
  const gone = status === 'vendido' || status === 'alugado';
  if (gone !== (preco === null)) {
    const message = gone ? 'Vendido ou alugado não mostra preço' : 'Preço obrigatório';
    ctx.addIssue({ code: 'custom', path: ['preco'], message });
  }
  if (
    (status === 'vendido' && finalidade !== 'venda') ||
    (status === 'alugado' && finalidade !== 'locacao')
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['status'],
      message: 'Status não combina com finalidade',
    });
  }
}

/** Resumo para lista, pins e filtros (RF-04, RF-20). Estrito: campo extra é rejeitado. */
export const ListingCard = z.strictObject(cardShape).superRefine(checkCard);
export type ListingCard = z.infer<typeof ListingCard>;

/**
 * Ficha pública (RF-32). Estrito em todos os níveis: sem `geom`, número, complemento ou CEP.
 * Valide toda resposta pública com este schema antes de enviar (RNF-20).
 */
export const ListingPublic = z
  .strictObject({
    ...cardShape,
    descricao: text(DESCRIPTION_MAX, 0).nullable(),
    condominio: Money.nullable(),
    iptuAnual: Money.nullable(),
    suites: Count.nullable(),
    banheiros: Count.nullable(),
    andar: andar.nullable(),
    ano: ListingDataFields.shape.ano,
    aceitaPet: z.boolean().nullable(),
    mobiliado: z.boolean().nullable(),
    caracteristicas: features,
    tourUrl: HttpUrl.nullable(),
    fotos: z.array(PhotoPublic).max(PHOTO_MAX_PER_LISTING),
    corretor: BrokerPublic,
    imobiliaria: z.strictObject({ nome: text(80), creci: CreciJ }).nullable(),
  })
  .superRefine((listing, ctx) => {
    checkCard(listing, ctx);
    if (listing.preco !== null) return;
    for (const field of ['condominio', 'iptuAnual'] as const) {
      if (listing[field] !== null) {
        ctx.addIssue({ code: 'custom', path: [field], message: 'Vendido ou alugado sem valores' });
      }
    }
  });
export type ListingPublic = z.infer<typeof ListingPublic>;

/** Recorta o card de uma ficha já validada. */
export function toListingCard(listing: ListingPublic): ListingCard {
  const keys = Object.keys(cardShape) as (keyof typeof cardShape)[];
  return Object.fromEntries(keys.map((key) => [key, listing[key]])) as ListingCard;
}

/** Área que representa o imóvel em cards, filtros e ordenação. */
export const mainArea = (listing: {
  areaUtil: number | null;
  areaTotal: number | null;
}): number | null => listing.areaUtil ?? listing.areaTotal;
