// `notifications.*` (E11). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const notificationsSubscribePush = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'notifications.subscribePush'>) => data)
  .handler(({ data }) => fnStub('notifications.subscribePush', data));

export const notificationsUnsubscribePush = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'notifications.unsubscribePush'>) => data)
  .handler(({ data }) => fnStub('notifications.unsubscribePush', data));

export const notificationsPreferences = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'notifications.preferences'>) => data)
  .handler(({ data }) => fnStub('notifications.preferences', data));
