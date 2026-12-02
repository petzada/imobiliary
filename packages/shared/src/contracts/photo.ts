// Fotos do imóvel (PRD §11.1, RF-30, RF-43, RF-76).
import { z } from 'zod';

import { AssetUrl, Id, StorageKey, text } from './primitives';

export const PHOTO_MAX_PER_LISTING = 40;
export const PHOTO_MAX_BYTES = 20 * 1024 * 1024;
export const PHOTO_VARIANT_WIDTHS = [320, 800, 1600] as const;

export const PhotoMimeType = z.enum(
  ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
  'Envie JPG, PNG, WebP ou HEIC',
);
export type PhotoMimeType = z.infer<typeof PhotoMimeType>;
export const PhotoStatus = z.enum(['enviando', 'processando', 'pronta', 'erro']);
export type PhotoStatus = z.infer<typeof PhotoStatus>;
export const RoomType = z.enum([
  'fachada',
  'sala',
  'cozinha',
  'quarto',
  'suite',
  'banheiro',
  'varanda',
  'area_gourmet',
  'area_servico',
  'escritorio',
  'garagem',
  'quintal',
  'piscina',
  'area_lazer',
  'vista',
  'planta',
  'outro',
]);
export type RoomType = z.infer<typeof RoomType>;
export const PhotoQualityFlag = z.enum(['escura', 'tremida', 'torta', 'duplicada']);
export type PhotoQualityFlag = z.infer<typeof PhotoQualityFlag>;

/** Arquivo anunciado antes do upload; o conteúdo é conferido de novo no processamento. */
export const PhotoUploadFile = z.strictObject({
  nome: text(255),
  mimeType: PhotoMimeType,
  bytes: z.int().positive().max(PHOTO_MAX_BYTES, 'A foto deve ter até 20 MB'),
});
export type PhotoUploadFile = z.infer<typeof PhotoUploadFile>;

const dimension = z.int().positive();

export const Photo = z.object({
  id: Id,
  listingId: Id,
  r2Key: StorageKey,
  ordem: z.int().min(0),
  capa: z.boolean(),
  largura: dimension.nullable(),
  altura: dimension.nullable(),
  phash: z.string().max(64).nullable(),
  comodoIa: RoomType.nullable(),
  comodoEditado: RoomType.nullable(),
  qualidadeFlags: z.array(PhotoQualityFlag),
  status: PhotoStatus,
});
export type Photo = z.infer<typeof Photo>;

/** Legenda em uso: a correção do corretor vale mais que a sugestão da IA. */
export const photoRoom = (photo: Pick<Photo, 'comodoIa' | 'comodoEditado'>): RoomType | null =>
  photo.comodoEditado ?? photo.comodoIa;

/** Só variantes processadas (sem EXIF); nunca a original. */
export const PhotoPublic = z.strictObject({
  id: Id,
  largura: dimension,
  altura: dimension,
  comodo: RoomType.nullable(),
  urls: z.strictObject({ w320: AssetUrl, w800: AssetUrl, w1600: AssetUrl }),
});
export type PhotoPublic = z.infer<typeof PhotoPublic>;
