// Um `dados` válido por evento; o tipo cobra os eventos novos do contrato.
import { queueMessage } from '@imobiliary/shared/contracts';
import type { EventName, Message } from '../src/events';

const listing = { orgId: 'org-1', listingId: 'imovel-1' };
const codigoIbge = '3547809';

export const samples: { [E in EventName]: Parameters<typeof queueMessage<E>>[1] } = {
  'photo.process': { ...listing, photoId: 'foto-1' },
  'photo.ready': { ...listing, photoId: 'foto-1' },
  'listing.changed': listing,
  'listing.published': { ...listing, codigoIbge },
  'ai.text': { ...listing, jobId: 'ia-1' },
  'ai.photos': { ...listing, jobId: 'ia-1' },
  'notify.send': { destinatario: { tipo: 'plataforma' }, aviso: { modelo: 'vitrine_pausada' } },
  'coverage.expand': { codigoIbge },
  'coverage.published': { codigoIbge, status: 'publicado', versao: 'v1' },
  'poi.updated': { codigoIbge, versao: 'v1' },
  'import.run': { orgId: 'org-1', importJobId: 'importacao-1' },
  'export.run': { orgId: 'org-1', exportJobId: 'exportacao-1' },
  'retention.run': { scheduledTime: 1 },
  'listing.lifecycle': { scheduledTime: 1 },
};

export const sample = <E extends EventName>(event: E): Message<E> =>
  queueMessage<E>(event, samples[event], {
    id: `msg-${event.replace('.', '-')}`,
    ocorridoEm: '2026-12-02T12:00:00Z',
  });
