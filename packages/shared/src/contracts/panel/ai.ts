// `ai.*` (E14): trabalhos assíncronos; o resultado é sugestão que o corretor revisa (RF-75, RF-76).
import { z } from 'zod';

import { ApiError } from '../api/errors';
import { DESCRIPTION_MAX, TITLE_MAX } from '../listing';
import { PhotoQualityFlag, RoomType } from '../photo';
import { Id, Money, text, Timestamp } from '../primitives';
import { fnFactory, JobStatus, Total } from './common';

const fn = fnFactory('E14');

export const AI_TEXTS_PER_SEAT_MONTH = 100;
export const AI_ORG_MONTHLY_CAP_USD = 3;

export const AiTone = z.enum(['direto', 'acolhedor', 'sofisticado']);
export type AiTone = z.infer<typeof AiTone>;

export const AiTextResult = z.strictObject({
  titulo: text(TITLE_MAX),
  descricao: text(DESCRIPTION_MAX),
  avisos: z.array(text(300)),
});
export type AiTextResult = z.infer<typeof AiTextResult>;

export const AiPhotosResult = z.strictObject({
  fotos: z.array(
    z.strictObject({
      photoId: Id,
      comodo: RoomType,
      qualidadeFlags: z.array(PhotoQualityFlag),
    }),
  ),
  /** Aceita com `photos.reorder` e `photos.setCover`. */
  ordemSugerida: z.array(Id),
  capaSugerida: Id.nullable(),
  faltamFotos: Total,
});
export type AiPhotosResult = z.infer<typeof AiPhotosResult>;

const job = {
  jobId: Id,
  listingId: Id,
  status: JobStatus,
  erro: ApiError.nullable(),
  criadoEm: Timestamp,
};
export const AiTextJob = z.strictObject({
  ...job,
  tipo: z.literal('texto'),
  resultado: AiTextResult.nullable(),
});
export const AiPhotosJob = z.strictObject({
  ...job,
  tipo: z.literal('fotos'),
  resultado: AiPhotosResult.nullable(),
});
export const AiJob = z.discriminatedUnion('tipo', [AiTextJob, AiPhotosJob]);
export type AiJob = z.infer<typeof AiJob>;

export const AiUsage = z.strictObject({
  textos: z.strictObject({ usados: Total, limite: Total }),
  custoUsd: z.strictObject({ usado: Money, teto: Money }),
  alerta: z.boolean(),
  /** Trabalhos do imóvel informado: é por aqui que a tela acompanha o resultado. */
  trabalhos: z.array(AiJob),
});

export const aiFns = {
  generateText: fn(
    'membro',
    z.strictObject({ listingId: Id, tom: AiTone.default('direto') }),
    AiTextJob,
  ),
  analyzePhotos: fn('membro', z.strictObject({ listingId: Id }), AiPhotosJob),
  usage: fn('membro', z.strictObject({ listingId: Id.optional() }), AiUsage),
};
