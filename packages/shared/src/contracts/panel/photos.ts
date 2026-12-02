// `photos.*` (E10): upload multiparte retomável direto ao R2 (RF-43).
import { z } from 'zod';

import { Photo, PHOTO_MAX_PER_LISTING, PhotoPublic, PhotoUploadFile } from '../photo';
import { AssetUrl, Id, text, Timestamp } from '../primitives';
import { fnFactory } from './common';

const fn = fnFactory('E10');

export const PanelPhoto = Photo.extend({
  /** `null` até o processamento terminar. */
  urls: PhotoPublic.shape.urls.nullable(),
});
export type PanelPhoto = z.infer<typeof PanelPhoto>;

export const PhotoList = z.strictObject({
  fotos: z.array(PanelPhoto).max(PHOTO_MAX_PER_LISTING),
});

export const PhotoUploadPlan = z.strictObject({
  photoId: Id,
  uploadId: text(512),
  tamanhoParte: z.int().positive(),
  partes: z.array(z.strictObject({ numero: z.int().min(1), url: AssetUrl })).min(1),
  expiraEm: Timestamp,
});
export type PhotoUploadPlan = z.infer<typeof PhotoUploadPlan>;

const onePhoto = { listingId: Id, photoId: Id };

export const photosFns = {
  createUploadUrl: fn(
    'membro',
    z.strictObject({
      listingId: Id,
      arquivo: PhotoUploadFile,
      /** Retoma um envio interrompido: devolve novas URLs para o mesmo `uploadId`. */
      retomar: z.strictObject({ photoId: Id, uploadId: text(512) }).optional(),
    }),
    PhotoUploadPlan,
  ),
  completeUpload: fn(
    'membro',
    z.strictObject({
      ...onePhoto,
      uploadId: text(512),
      partes: z.array(z.strictObject({ numero: z.int().min(1), etag: text(200) })).min(1),
    }),
    PanelPhoto,
  ),
  reorder: fn(
    'membro',
    z.strictObject({ listingId: Id, photoIds: z.array(Id).min(1).max(PHOTO_MAX_PER_LISTING) }),
    PhotoList,
  ),
  setCover: fn('membro', z.strictObject(onePhoto), PhotoList),
  remove: fn('membro', z.strictObject(onePhoto), PhotoList),
};
