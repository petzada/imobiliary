// `exports.*` (E13). O token do feed é real (RF-48); a exportação completa (E13-06) segue como
// demonstração.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { variaveis } from '../auth/requisicao';
import { fnDaOrganizacao } from '../org/servidor';
import { fnStub } from '../stubs/fn';
import { feedToken, rotateFeedToken } from './feed';

/** A URL entregue ao portal fica no domínio raiz; sem ele (modo local), no endereço do pedido. */
const origin = () => new URL(variaveis().BETTER_AUTH_URL || getRequest().url).origin;

export const exportsRequestFullExport = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'exports.requestFullExport'>) => data)
  .handler(({ data }) => fnStub('exports.requestFullExport', data));

export const exportsReport = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'exports.report'>) => data)
  .handler(({ data }) => fnStub('exports.report', data));

export const exportsFeedToken = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'exports.feedToken'>) => data)
  .handler(({ data }) =>
    fnDaOrganizacao('exports.feedToken', data, (member) => feedToken(member, origin())),
  );

export const exportsRotateFeedToken = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'exports.rotateFeedToken'>) => data)
  .handler(({ data }) =>
    fnDaOrganizacao('exports.rotateFeedToken', data, (member) => rotateFeedToken(member, origin())),
  );
