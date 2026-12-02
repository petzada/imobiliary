// `listings.*` (E10): carteira, cadastro em etapas e ciclo de vida (RF-40 a RF-46, RF-62).
import { z } from 'zod';

import {
  ListingDataFields,
  ListingLocationFields,
  ListingPrivate,
  ListingStatus,
  Purpose,
} from '../listing';
import { RoomType, PHOTO_MAX_PER_LISTING } from '../photo';
import { AssetUrl, HttpUrl, Id, PersonName, Price, text, Timestamp } from '../primitives';
import { Done, fnFactory, pageInput, paginated, Total } from './common';
import { PanelPhoto } from './photos';

const fn = fnFactory('E10');

/** Agregados dos últimos 30 dias, sem identificar visitante (E07-10, E10-08). */
export const ListingStats = z.strictObject({
  fichas30d: Total,
  contatos30d: Total,
  leads30d: Total,
});
export type ListingStats = z.infer<typeof ListingStats>;

export const ListingSummary = z.strictObject({
  id: Id,
  codigo: ListingPrivate.shape.codigo,
  slug: ListingPrivate.shape.slug,
  status: ListingStatus,
  finalidade: Purpose.nullable(),
  tipo: ListingDataFields.shape.tipo,
  titulo: z.string().nullable(),
  preco: Price.nullable(),
  bairro: z.string().nullable(),
  cidade: z.string().nullable(),
  capaUrl: AssetUrl.nullable(),
  responsavelId: Id,
  /** Fila "precisa de localização" (E13-04). */
  precisaLocalizacao: z.boolean(),
  fotosProntas: z.int().min(0),
  ...ListingStats.shape,
  publicadoEm: Timestamp.nullable(),
  atualizadoEm: Timestamp,
  excluidoEm: Timestamp.nullable(),
});
export type ListingSummary = z.infer<typeof ListingSummary>;

const PublishIssueSchema = z.strictObject({ campo: z.string(), mensagem: z.string() });

export const ListingDetail = z.strictObject({
  listing: ListingPrivate,
  fotos: z.array(PanelPhoto).max(PHOTO_MAX_PER_LISTING),
  responsavel: z.strictObject({ id: Id, nome: PersonName }),
  /** Resultado de `checkPublish`, para a tela de revisão. */
  publicacao: z.strictObject({
    ok: z.boolean(),
    erros: z.array(PublishIssueSchema),
    avisos: z.array(PublishIssueSchema),
  }),
  podeEditar: z.boolean(),
  estatisticas: ListingStats,
  /** `null` enquanto o imóvel não está na vitrine. */
  urlPublica: HttpUrl.nullable(),
});
export type ListingDetail = z.infer<typeof ListingDetail>;

export const ListingListInput = z.strictObject({
  status: z.array(ListingStatus).max(6).optional(),
  finalidade: Purpose.optional(),
  cidade: text(80).optional(),
  responsavelId: Id.optional(),
  busca: text(100, 0).optional(),
  precisaLocalizacao: z.boolean().optional(),
  lixeira: z.boolean().default(false),
  ...pageInput,
});

export const ListingList = paginated(ListingSummary).extend({
  /** Números do início do painel (T9). */
  resumo: z.strictObject({
    vitrine30d: Total,
    ...ListingStats.shape,
    leadsNovos: Total,
    aRevisar: Total,
  }),
});

const step = { listingId: Id };
/** Uma etapa por vez, com salvamento parcial (RF-40). Campo ausente não muda. */
export const ListingStepInput = z.discriminatedUnion('etapa', [
  z.strictObject({
    ...step,
    etapa: z.literal('localizacao'),
    dados: ListingLocationFields.partial(),
  }),
  z.strictObject({ ...step, etapa: z.literal('dados'), dados: ListingDataFields.partial() }),
  z.strictObject({
    ...step,
    etapa: z.literal('fotos'),
    /** Legenda do cômodo corrigida pelo corretor (RF-30). */
    dados: z.strictObject({
      legendas: z
        .array(z.strictObject({ photoId: Id, comodo: RoomType.nullable() }))
        .max(PHOTO_MAX_PER_LISTING),
    }),
  }),
  z.strictObject({
    ...step,
    etapa: z.literal('revisao'),
    /** Troca de responsável (RF-71); só gestor. */
    dados: z.strictObject({ responsavelId: Id.optional() }),
  }),
]);
export type ListingStepInput = z.infer<typeof ListingStepInput>;

const one = z.strictObject({ listingId: Id });
/** Ações em lote (E10-01). */
const many = z.strictObject({ listingIds: z.array(Id).min(1).max(200) });

export const listingsFns = {
  list: fn('membro', ListingListInput, ListingList),
  get: fn('membro', one, ListingDetail),
  createDraft: fn('membro', z.strictObject({ responsavelId: Id.optional() }), ListingDetail),
  updateStep: fn('membro', ListingStepInput, ListingDetail),
  publish: fn('membro', one, ListingDetail),
  setStatus: fn(
    'membro',
    many.extend({ status: ListingStatus.exclude(['rascunho']) }),
    z.strictObject({ itens: z.array(ListingSummary) }),
  ),
  duplicate: fn('membro', one, ListingDetail),
  trash: fn('membro', many, Done),
  restore: fn('membro', many, Done),
  confirmAvailable: fn('membro', one, z.strictObject({ confirmadoEm: Timestamp })),
};
