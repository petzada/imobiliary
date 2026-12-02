// `admin.*` (E16). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const adminCreciQueue = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'admin.creciQueue'>) => data)
  .handler(({ data }) => fnStub('admin.creciQueue', data));

export const adminCreciDecide = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'admin.creciDecide'>) => data)
  .handler(({ data }) => fnStub('admin.creciDecide', data));

export const adminOrgs = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'admin.orgs'>) => data)
  .handler(({ data }) => fnStub('admin.orgs', data));

export const adminEnterSupport = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'admin.enterSupport'>) => data)
  .handler(({ data }) => fnStub('admin.enterSupport', data));

export const adminReports = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'admin.reports'>) => data)
  .handler(({ data }) => fnStub('admin.reports', data));

export const adminCoverage = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'admin.coverage'>) => data)
  .handler(({ data }) => fnStub('admin.coverage', data));

export const adminReprocessCoverage = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'admin.reprocessCoverage'>) => data)
  .handler(({ data }) => fnStub('admin.reprocessCoverage', data));

export const adminWhatsappStatus = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'admin.whatsappStatus'>) => data)
  .handler(({ data }) => fnStub('admin.whatsappStatus', data));

export const adminAiCosts = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'admin.aiCosts'>) => data)
  .handler(({ data }) => fnStub('admin.aiCosts', data));

export const adminSetBeta = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'admin.setBeta'>) => data)
  .handler(({ data }) => fnStub('admin.setBeta', data));
