// `exports.*` (E13). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const exportsRequestFullExport = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'exports.requestFullExport'>) => data)
  .handler(({ data }) => fnStub('exports.requestFullExport', data));

export const exportsReport = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'exports.report'>) => data)
  .handler(({ data }) => fnStub('exports.report', data));

export const exportsFeedToken = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'exports.feedToken'>) => data)
  .handler(({ data }) => fnStub('exports.feedToken', data));

export const exportsRotateFeedToken = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'exports.rotateFeedToken'>) => data)
  .handler(({ data }) => fnStub('exports.rotateFeedToken', data));
