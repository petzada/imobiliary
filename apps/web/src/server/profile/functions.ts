// `profile.*` (E09). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const profileGet = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'profile.get'>) => data)
  .handler(({ data }) => fnStub('profile.get', data));

export const profileUpdate = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'profile.update'>) => data)
  .handler(({ data }) => fnStub('profile.update', data));
