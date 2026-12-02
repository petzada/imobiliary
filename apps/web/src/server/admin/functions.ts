// `admin.*` (E16). `creciQueue` é real (E16-01); as demais seguem como stubs de demonstração:
// troque o corpo do `handler` pela implementação real, com `fnDaPlataforma` e `comBancoAdmin`.
import { ApiException, type FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnDaPlataforma } from '../org/servidor';
import { fnStub } from '../stubs/fn';
import { comBancoAdmin, ipDoPedido } from './banco';
import { listarFilaDoCreci } from './creci';

export const adminCreciQueue = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'admin.creciQueue'>) => data)
  .handler(({ data }) =>
    fnDaPlataforma('admin.creciQueue', data, async ({ userId }, entrada) => {
      const acesso = { adminId: userId, ipHash: await ipDoPedido() };
      return comBancoAdmin((db) => listarFilaDoCreci(db, acesso, entrada));
    }),
  );

// A entrada do contrato não diz qual CRECI foi analisado: decidir por ela aprovaria um número
// trocado durante a análise. Fica fechada até um ADR incluir o CRECI; a tela usa
// `decidirCreciNaFila` (`creci-funcoes.ts`).
export const adminCreciDecide = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'admin.creciDecide'>) => data)
  .handler(({ data }) =>
    fnDaPlataforma('admin.creciDecide', data, () => {
      throw new ApiException('nao_implementado', 'Decida pela fila do CRECI');
    }),
  );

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
