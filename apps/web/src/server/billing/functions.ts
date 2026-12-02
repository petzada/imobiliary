// `billing.*` (E15). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização. A criação no Asaas já existe
// (`assinar.ts`); ligar `billing.subscribe` depende de o contrato receber o CPF ou CNPJ (ADR).
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const billingSummary = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'billing.summary'>) => data)
  .handler(({ data }) => fnStub('billing.summary', data));

export const billingSubscribe = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'billing.subscribe'>) => data)
  .handler(({ data }) => fnStub('billing.subscribe', data));

export const billingChangeMethod = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'billing.changeMethod'>) => data)
  .handler(({ data }) => fnStub('billing.changeMethod', data));

export const billingSwitchAnnual = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'billing.switchAnnual'>) => data)
  .handler(({ data }) => fnStub('billing.switchAnnual', data));

export const billingCancel = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'billing.cancel'>) => data)
  .handler(({ data }) => fnStub('billing.cancel', data));
