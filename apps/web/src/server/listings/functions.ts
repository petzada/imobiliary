// `listings.*` (E10). Carteira, detalhe, status, cópia e lixeira são reais (E10-01); o cadastro
// em etapas, a publicação e a confirmação seguem como stubs até as issues deles.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnDaOrganizacao } from '../org/servidor';
import { fnStub } from '../stubs/fn';
import { listarImoveis, moverParaLixeira, mudarStatus, restaurar } from './carteira';
import { detalhar, duplicarImovel } from './detalhe';
import { avisarMudanca } from './eventos';

export const listingsList = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.list'>) => data)
  .handler(({ data }) => fnDaOrganizacao('listings.list', data, listarImoveis));

export const listingsGet = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.get'>) => data)
  .handler(({ data }) =>
    fnDaOrganizacao('listings.get', data, ({ noBanco, ...quem }, { listingId }) =>
      noBanco((tx) => detalhar(tx, quem, listingId)),
    ),
  );

export const listingsCreateDraft = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.createDraft'>) => data)
  .handler(({ data }) => fnStub('listings.createDraft', data));

export const listingsUpdateStep = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.updateStep'>) => data)
  .handler(({ data }) => fnStub('listings.updateStep', data));

export const listingsPublish = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.publish'>) => data)
  .handler(({ data }) => fnStub('listings.publish', data));

// As três ações abaixo mudam o que a vitrine mostra: avisam depois de gravar (E10-06 reusa).
export const listingsSetStatus = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.setStatus'>) => data)
  .handler(({ data }) =>
    fnDaOrganizacao('listings.setStatus', data, async (contexto, entrada) => {
      const saida = await mudarStatus(contexto, entrada);
      await avisarMudanca(contexto.orgId, entrada.listingIds);
      return saida;
    }),
  );

export const listingsDuplicate = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.duplicate'>) => data)
  .handler(({ data }) => fnDaOrganizacao('listings.duplicate', data, duplicarImovel));

export const listingsTrash = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.trash'>) => data)
  .handler(({ data }) =>
    fnDaOrganizacao('listings.trash', data, async (contexto, entrada) => {
      const saida = await moverParaLixeira(contexto, entrada);
      await avisarMudanca(contexto.orgId, entrada.listingIds);
      return saida;
    }),
  );

export const listingsRestore = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.restore'>) => data)
  .handler(({ data }) =>
    fnDaOrganizacao('listings.restore', data, async (contexto, entrada) => {
      const saida = await restaurar(contexto, entrada);
      await avisarMudanca(contexto.orgId, entrada.listingIds);
      return saida;
    }),
  );

export const listingsConfirmAvailable = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.confirmAvailable'>) => data)
  .handler(({ data }) => fnStub('listings.confirmAvailable', data));
