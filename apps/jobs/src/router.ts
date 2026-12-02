// Roteamento central (E01). O épico dono preenche só o consumidor na sua pasta.
import * as ai from './ai';
import * as coverage from './coverage';
import { eventFromQueue, type EventName, type JobHandler } from './events';
import * as feeds from './feeds';
import * as imports from './import';
import * as listings from './listings';
import * as notify from './notify';
import * as photos from './photos';
import * as retention from './retention';
import * as vitrine from './vitrine';

export type Subscribers = Readonly<Record<EventName, readonly JobHandler[]>>;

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

  for (const message of batch.messages) {
    const context = { env, messageId: message.id, attempts: message.attempts };
    const results = await Promise.allSettled(
      routes[event].map(async (handler) => handler(message.body, context)),
    );
    const errors = results.flatMap((r) => (r.status === 'rejected' ? [errorName(r.reason)] : []));
    // Nem o corpo nem o texto do erro vão para o log: podem conter dado pessoal.
    const entry = { event, messageId: message.id, attempts: message.attempts };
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
