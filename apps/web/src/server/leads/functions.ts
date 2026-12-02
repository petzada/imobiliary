// `leads.*` (E11). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const leadsList = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'leads.list'>) => data)
  .handler(({ data }) => fnStub('leads.list', data));

export const leadsGet = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'leads.get'>) => data)
  .handler(({ data }) => fnStub('leads.get', data));

export const leadsSetStatus = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'leads.setStatus'>) => data)
  .handler(({ data }) => fnStub('leads.setStatus', data));

export const leadsAddNote = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'leads.addNote'>) => data)
  .handler(({ data }) => fnStub('leads.addNote', data));

export const leadsExportCsv = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'leads.exportCsv'>) => data)
  .handler(({ data }) => fnStub('leads.exportCsv', data));
