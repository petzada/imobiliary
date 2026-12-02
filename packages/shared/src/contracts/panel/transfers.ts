// `imports.*` e `exports.*` (E13): VRSync, CSV, feed e exportação completa (RF-47, RF-48, RF-82).
import { z } from 'zod';

import { ImportSource } from '../listing';
import { HttpUrl, Id, text, Timestamp } from '../primitives';
import { fnFactory, JobStatus, NoInput, SignedUpload, Total } from './common';

const fn = fnFactory('E13');

export const IMPORT_MAX_BYTES = 50 * 1024 * 1024;

export const ImportJob = z.strictObject({
  id: Id,
  origem: ImportSource,
  status: JobStatus,
  total: Total,
  importados: Total,
  comAviso: Total,
  comErro: Total,
  criadoEm: Timestamp,
  concluidoEm: Timestamp.nullable(),
});
export type ImportJob = z.infer<typeof ImportJob>;

export const ImportItem = z.strictObject({
  /** Linha do CSV ou `ListingID` do XML. */
  referencia: text(200),
  resultado: z.enum(['importado', 'aviso', 'erro']),
  listingId: Id.nullable(),
  mensagens: z.array(text(300)),
});
export type ImportItem = z.infer<typeof ImportItem>;

/** `preparar` devolve a URL de envio; `concluir` dispara `import.run`. */
export const ImportUploadInput = z.discriminatedUnion('etapa', [
  z.strictObject({
    etapa: z.literal('preparar'),
    nome: text(255),
    formato: z.enum(['xml', 'csv']),
    bytes: z.int().positive().max(IMPORT_MAX_BYTES, 'O arquivo deve ter até 50 MB'),
  }),
  z.strictObject({ etapa: z.literal('concluir'), importJobId: Id }),
]);

export const ExportJob = z.strictObject({
  id: Id,
  tipo: z.literal('completa'),
  status: JobStatus,
  arquivoUrl: HttpUrl.nullable(),
  expiraEm: Timestamp.nullable(),
  criadoEm: Timestamp,
});
export type ExportJob = z.infer<typeof ExportJob>;

export const FeedExport = z.strictObject({
  token: z.string().min(16).max(512),
  url: HttpUrl,
  ultimaGeracao: Timestamp.nullable(),
  /** Aviso no painel: imóveis publicados que o portal não aceita. */
  foraDoFeed: z.array(z.strictObject({ listingId: Id, motivo: text(200) })),
});
export type FeedExport = z.infer<typeof FeedExport>;

export const importsFns = {
  uploadFile: fn(
    'gestor',
    ImportUploadInput,
    z.strictObject({ importacao: ImportJob, envio: SignedUpload.nullable() }),
  ),
  /** `null` desliga a sincronização diária. */
  setFeedUrl: fn(
    'gestor',
    z.strictObject({ url: HttpUrl.nullable() }),
    z.strictObject({ url: HttpUrl.nullable(), ultimaSincronizacao: Timestamp.nullable() }),
  ),
  report: fn(
    'gestor',
    z.strictObject({ importJobId: Id.optional() }),
    z.strictObject({
      feedUrl: HttpUrl.nullable(),
      importacoes: z.array(ImportJob),
      /** Itens da importação pedida (ou da mais recente). */
      itens: z.array(ImportItem),
    }),
  ),
};

export const exportsFns = {
  requestFullExport: fn('gestor', NoInput, ExportJob),
  report: fn('gestor', NoInput, z.strictObject({ exportacoes: z.array(ExportJob) })),
  feedToken: fn('gestor', NoInput, FeedExport),
  rotateFeedToken: fn('gestor', NoInput, FeedExport),
};
