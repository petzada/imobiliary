// `imports.*` (E13). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const importsUploadFile = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'imports.uploadFile'>) => data)
  .handler(({ data }) => fnStub('imports.uploadFile', data));

export const importsSetFeedUrl = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'imports.setFeedUrl'>) => data)
  .handler(({ data }) => fnStub('imports.setFeedUrl', data));

export const importsReport = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'imports.report'>) => data)
  .handler(({ data }) => fnStub('imports.report', data));
