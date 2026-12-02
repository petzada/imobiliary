// Roteamento central (E01). O épico dono preenche só o consumidor na sua pasta.
import { QueueMessage } from '@imobiliary/shared/contracts';
import * as ai from './ai';
import * as coverage from './coverage';
import {
  eventFromQueue,
  type EventName,
  type JobContext,
  type JobHandler,
  type Message,
} from './events';
import * as exportJobs from './export';
import * as feeds from './feeds';
import * as imports from './import';
import * as listings from './listings';
import * as notify from './notify';
import * as photos from './photos';
import * as retention from './retention';
import * as vitrine from './vitrine';

/** Por extenso, para que um consumidor genérico (`JobHandler`) sirva a qualquer evento. */
export type Subscribers = {
  readonly [E in EventName]: readonly ((
    message: Message<E>,
    context: JobContext,
  ) => Promise<void>)[];
};

/** A fila aceita um só Worker consumidor: a distribuição entre domínios é feita aqui. */
export const subscribers: Subscribers = {
  'photo.process': [photos.onPhotoProcess],
  'photo.ready': [photos.onPhotoReady, ai.onPhotoReady],
  'listing.changed': [vitrine.onListingChanged, coverage.onListingChanged, feeds.onListingChanged],
  'listing.published': [
    vitrine.onListingPublished,
    coverage.onListingPublished,
    feeds.onListingPublished,
  ],
  'ai.text': [ai.onAiText],
  'ai.photos': [ai.onAiPhotos],
  'notify.send': [notify.onNotifySend],
  'coverage.expand': [coverage.onCoverageExpand],
  'coverage.published': [coverage.onCoveragePublished, vitrine.onCoveragePublished],
  'poi.updated': [vitrine.onPoiUpdated],
  'import.run': [imports.onImportRun],
  'export.run': [exportJobs.onExportRun],
  'retention.run': [retention.onRetentionRun],
  'listing.lifecycle': [listings.onListingLifecycle],
};

export async function consume(
  batch: MessageBatch,
  env: Env,
  routes: Subscribers = subscribers,
): Promise<void> {
  const event = eventFromQueue(batch.queue);
  if (!event) {
    console.error({ queue: batch.queue, outcome: 'unknown-queue' });
    batch.retryAll();
    return;
  }

  const handlers = routes[event] as readonly JobHandler[];

  for (const message of batch.messages) {
    // Nem o corpo nem o texto do erro vão para o log: podem conter dado pessoal.
    const entry = { event, messageId: message.id, attempts: message.attempts };
    const body = QueueMessage.safeParse(message.body);
    if (!body.success || body.data.tipo !== event) {
      // Fora do contrato: reentrega e, esgotadas as tentativas, fila morta (nada se perde).
      console.error({ ...entry, outcome: 'invalid' });
      message.retry();
      continue;
    }
    const context = { env, messageId: message.id, attempts: message.attempts };
    const results = await Promise.allSettled(
      handlers.map(async (handler) => handler(body.data, context)),
    );
    const errors = results.flatMap((r) => (r.status === 'rejected' ? [errorName(r.reason)] : []));
    if (errors.length === 0) {
      console.log({ ...entry, outcome: 'ack' });
      message.ack();
    } else {
      console.error({ ...entry, outcome: 'retry', errors });
      message.retry();
    }
  }
}

function errorName(reason: unknown): string {
  return reason instanceof Error ? reason.name : typeof reason;
}
