// `privacy.*` (E18). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const privacyList = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'privacy.list'>) => data)
  .handler(({ data }) => fnStub('privacy.list', data));

export const privacyResolve = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'privacy.resolve'>) => data)
  .handler(({ data }) => fnStub('privacy.resolve', data));
