// `listings.*` (E10). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const listingsList = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.list'>) => data)
  .handler(({ data }) => fnStub('listings.list', data));

export const listingsGet = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.get'>) => data)
  .handler(({ data }) => fnStub('listings.get', data));

export const listingsCreateDraft = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.createDraft'>) => data)
  .handler(({ data }) => fnStub('listings.createDraft', data));

export const listingsUpdateStep = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.updateStep'>) => data)
  .handler(({ data }) => fnStub('listings.updateStep', data));

export const listingsPublish = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.publish'>) => data)
  .handler(({ data }) => fnStub('listings.publish', data));

export const listingsSetStatus = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.setStatus'>) => data)
  .handler(({ data }) => fnStub('listings.setStatus', data));

export const listingsDuplicate = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.duplicate'>) => data)
  .handler(({ data }) => fnStub('listings.duplicate', data));

export const listingsTrash = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.trash'>) => data)
  .handler(({ data }) => fnStub('listings.trash', data));

export const listingsRestore = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.restore'>) => data)
  .handler(({ data }) => fnStub('listings.restore', data));

export const listingsConfirmAvailable = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.confirmAvailable'>) => data)
  .handler(({ data }) => fnStub('listings.confirmAvailable', data));
