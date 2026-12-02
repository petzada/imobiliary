// `notifications.*`. Inscrição de Web Push: E09-05. Preferências: E11-04.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';

import { ehModoLocal } from '../auth/config';
import { variaveis } from '../auth/requisicao';
import { fnDaOrganizacao } from '../org/servidor';
import { cancelar, inscrever } from './inscricoes';
import { preferencias } from './preferencias';

export const notificationsSubscribePush = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'notifications.subscribePush'>) => data)
  .handler(({ data }) =>
    fnDaOrganizacao('notifications.subscribePush', data, (contexto, entrada) =>
      inscrever(contexto, entrada, { local: ehModoLocal(variaveis(), new URL(getRequest().url)) }),
    ),
  );

export const notificationsUnsubscribePush = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'notifications.unsubscribePush'>) => data)
  .handler(({ data }) => fnDaOrganizacao('notifications.unsubscribePush', data, cancelar));

export const notificationsPreferences = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'notifications.preferences'>) => data)
  .handler(({ data }) => fnDaOrganizacao('notifications.preferences', data, preferencias));
