// `team.*` (E12). Convite, aceite e remoção são reais (E12-01); a regra de leads segue como stub
// até a E12-03. Organização e usuário vêm da sessão (`../org/README.md`).
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { comoUsuario } from '../org/acesso';
import { comAmbiente, fnDaOrganizacao } from '../org/servidor';
import { fnStub } from '../stubs/fn';
import { cobrancaDeAssentos } from './cobranca';
import { aceitarConvite, convidar } from './convites';
import { publicarAviso } from './fila';
import { removerDaEquipe } from './remocao';

export const teamInvite = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'team.invite'>) => data)
  .handler(({ data }) =>
    fnDaOrganizacao('team.invite', data, (contexto, entrada) =>
      convidar(contexto, entrada, publicarAviso),
    ),
  );

export const teamAccept = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'team.accept'>) => data)
  .handler(({ data }) =>
    // Aceitar cria o vínculo, que só o login do Better Auth grava.
    comAmbiente('team.accept', (ambiente) =>
      comoUsuario(ambiente, 'team.accept', data, (contexto, entrada) =>
        aceitarConvite(ambiente, contexto, entrada, cobrancaDeAssentos),
      ),
    ),
  );

export const teamRemove = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'team.remove'>) => data)
  .handler(({ data }) =>
    fnDaOrganizacao('team.remove', data, (contexto, entrada) =>
      removerDaEquipe(contexto, entrada, cobrancaDeAssentos),
    ),
  );

export const teamSetRoutingRule = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'team.setRoutingRule'>) => data)
  .handler(({ data }) => fnStub('team.setRoutingRule', data));
