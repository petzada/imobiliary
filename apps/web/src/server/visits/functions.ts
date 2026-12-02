// `visits.*` (E11). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const visitsList = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'visits.list'>) => data)
  .handler(({ data }) => fnStub('visits.list', data));

export const visitsGet = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'visits.get'>) => data)
  .handler(({ data }) => fnStub('visits.get', data));

export const visitsSetStatus = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'visits.setStatus'>) => data)
  .handler(({ data }) => fnStub('visits.setStatus', data));

export const visitsAddNote = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'visits.addNote'>) => data)
  .handler(({ data }) => fnStub('visits.addNote', data));

export const visitsExportCsv = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'visits.exportCsv'>) => data)
  .handler(({ data }) => fnStub('visits.exportCsv', data));

export const visitsConfirm = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'visits.confirm'>) => data)
  .handler(({ data }) => fnStub('visits.confirm', data));
