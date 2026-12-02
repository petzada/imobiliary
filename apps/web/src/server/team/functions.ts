// `team.*` (E12). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const teamInvite = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'team.invite'>) => data)
  .handler(({ data }) => fnStub('team.invite', data));

export const teamAccept = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'team.accept'>) => data)
  .handler(({ data }) => fnStub('team.accept', data));

export const teamRemove = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'team.remove'>) => data)
  .handler(({ data }) => fnStub('team.remove', data));

export const teamSetRoutingRule = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'team.setRoutingRule'>) => data)
  .handler(({ data }) => fnStub('team.setRoutingRule', data));
