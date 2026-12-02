// `listings.*` (E10). Carteira, detalhe, status, cópia, lixeira (E10-01) e confirmação de
// disponibilidade (E10-06) são reais; o cadastro em etapas e a publicação seguem como stubs.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnDaOrganizacao } from '../org/servidor';
import { fnStub } from '../stubs/fn';
import { listarImoveis, moverParaLixeira, mudarStatus, restaurar } from './carteira';
import { detalhar, duplicarImovel } from './detalhe';
import { confirmarDisponibilidade } from './disponibilidade';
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

// Status, lixeira e confirmação mudam o anúncio: avisam (`listing.changed`) depois de gravar.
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
  .handler(({ data }) =>
    fnDaOrganizacao('listings.confirmAvailable', data, async (contexto, entrada) => {
      const saida = await confirmarDisponibilidade(contexto, entrada);
      await avisarMudanca(contexto.orgId, [entrada.listingId]);
      return saida;
    }),
  );
