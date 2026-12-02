// `domains.*` (E17). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const domainsAdd = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'domains.add'>) => data)
  .handler(({ data }) => fnStub('domains.add', data));

export const domainsStatus = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'domains.status'>) => data)
  .handler(({ data }) => fnStub('domains.status', data));

export const domainsRemove = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'domains.remove'>) => data)
  .handler(({ data }) => fnStub('domains.remove', data));
