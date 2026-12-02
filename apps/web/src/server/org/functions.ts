// `org.*` (E09). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const orgGet = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'org.get'>) => data)
  .handler(({ data }) => fnStub('org.get', data));

export const orgUpdate = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'org.update'>) => data)
  .handler(({ data }) => fnStub('org.update', data));

export const orgCheckSlug = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'org.checkSlug'>) => data)
  .handler(({ data }) => fnStub('org.checkSlug', data));

export const orgGrantSupportAccess = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'org.grantSupportAccess'>) => data)
  .handler(({ data }) => fnStub('org.grantSupportAccess', data));

export const orgRevokeSupportAccess = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'org.revokeSupportAccess'>) => data)
  .handler(({ data }) => fnStub('org.revokeSupportAccess', data));
