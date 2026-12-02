// Filas e eventos (PRD §10.5.5). Entrega pelo menos uma vez: consumidores são idempotentes pelo
// `id` da mensagem. Nomes físicos de fila e o repasse a vários consumidores são do E01.
import { z } from 'zod';

import { API_VERSION, type Epic } from '../api/version';
import { CodigoIbge, Id, text, Timestamp } from '../primitives';
import { Notification } from './notify';

const listing = { orgId: Id, listingId: Id };
const photo = z.strictObject({ ...listing, photoId: Id });
const aiJob = z.strictObject({ ...listing, jobId: Id });
/** Instante do disparo, em milissegundos (`ScheduledController.scheduledTime`). */
const cron = z.strictObject({ scheduledTime: z.int().nonnegative() });

export const QUEUE_PAYLOADS = {
  'photo.process': photo,
  'photo.ready': photo,
  'listing.changed': z.strictObject(listing),
  'listing.published': z.strictObject({ ...listing, codigoIbge: CodigoIbge }),
  'ai.text': aiJob,
  'ai.photos': aiJob,
  'notify.send': Notification,
  'coverage.expand': z.strictObject({ codigoIbge: CodigoIbge }),
  'coverage.published': z.discriminatedUnion('status', [
    z.strictObject({ codigoIbge: CodigoIbge, status: z.literal('publicado'), versao: text(40) }),
    z.strictObject({ codigoIbge: CodigoIbge, status: z.literal('erro'), erro: text(1000) }),
  ]),
  'poi.updated': z.strictObject({ codigoIbge: CodigoIbge, versao: text(40) }),
  'import.run': z.strictObject({ orgId: Id, importJobId: Id }),
  /** Exportação completa da conta (E13-06, ADR 0003). */
  'export.run': z.strictObject({ orgId: Id, exportJobId: Id }),
  'retention.run': cron,
  'listing.lifecycle': cron,
};

export type QueueEventName = keyof typeof QUEUE_PAYLOADS;
export type QueuePayload<N extends QueueEventName> = z.output<(typeof QUEUE_PAYLOADS)[N]>;

export interface QueueRoute {
  /** `cron` = disparado por Cron Trigger. */
  produz: readonly (Epic | 'cron')[];
  consome: readonly string[];
}

export const QUEUE_ROUTES: Record<QueueEventName, QueueRoute> = {
  'photo.process': { produz: ['E10'], consome: ['E10'] },
  'photo.ready': { produz: ['E10'], consome: ['E10', 'E14'] },
  'listing.changed': { produz: ['E10', 'E13'], consome: ['E07-09', 'E04-09', 'E13-05'] },
  'listing.published': {
    produz: ['E10', 'E13'],
    consome: ['E07-04', 'E07-09', 'E04-09', 'E13-05'],
  },
  'ai.text': { produz: ['E14'], consome: ['E14'] },
  'ai.photos': { produz: ['E14'], consome: ['E14'] },
  'notify.send': {
    produz: ['E09', 'E10', 'E04', 'E11', 'E12', 'E13', 'E15', 'E16', 'E17', 'E18'],
    consome: ['E11-04'],
  },
  'coverage.expand': { produz: ['E04'], consome: ['E04-09'] },
  'coverage.published': { produz: ['E04'], consome: ['E04-09', 'E07-09'] },
  'poi.updated': { produz: ['E04'], consome: ['E07-04'] },
  'import.run': { produz: ['E13'], consome: ['E13'] },
  'export.run': { produz: ['E13'], consome: ['E13'] },
  'retention.run': { produz: ['cron'], consome: ['E18-04'] },
  'listing.lifecycle': { produz: ['cron'], consome: ['E10-06'] },
};

const envelope = { v: z.literal(API_VERSION), id: Id, ocorridoEm: Timestamp };
const message = <N extends QueueEventName>(tipo: N) =>
  z.strictObject({ ...envelope, tipo: z.literal(tipo), dados: QUEUE_PAYLOADS[tipo] });

export const QueueMessage = z.discriminatedUnion('tipo', [
  message('photo.process'),
  message('photo.ready'),
  message('listing.changed'),
  message('listing.published'),
  message('ai.text'),
  message('ai.photos'),
  message('notify.send'),
  message('coverage.expand'),
  message('coverage.published'),
  message('poi.updated'),
  message('import.run'),
  message('export.run'),
  message('retention.run'),
  message('listing.lifecycle'),
]);
export type QueueMessage = z.output<typeof QueueMessage>;

/** Monta e valida uma mensagem antes de publicar. */
export const queueMessage = <N extends QueueEventName>(
  tipo: N,
  dados: z.input<(typeof QUEUE_PAYLOADS)[N]>,
  meta: { id: string; ocorridoEm: string },
): Extract<QueueMessage, { tipo: N }> =>
  QueueMessage.parse({ v: API_VERSION, ...meta, tipo, dados }) as Extract<
    QueueMessage,
    { tipo: N }
  >;
