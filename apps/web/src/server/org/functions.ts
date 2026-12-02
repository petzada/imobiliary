// `org.*` (E09). `get` e `checkSlug` são reais; os demais seguem como stubs de demonstração
// até as issues deles (editar a conta: E09-03/04; suporte: tela do perfil e E16-03).
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';
import { detalharOrganizacao } from './detalhe';
import { fnDaOrganizacao, fnDoUsuario } from './servidor';
import { verificarSlug } from './slug';

export const orgGet = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'org.get'>) => data)
  .handler(({ data }) => fnDaOrganizacao('org.get', data, detalharOrganizacao));

export const orgUpdate = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'org.update'>) => data)
  .handler(({ data }) => fnStub('org.update', data));

export const orgCheckSlug = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'org.checkSlug'>) => data)
  .handler(({ data }) =>
    fnDoUsuario('org.checkSlug', data, ({ noBanco, sessao }, { slug }) =>
      noBanco((tx) => verificarSlug(tx, slug, sessao.organizacaoId)),
    ),
  );

export const orgGrantSupportAccess = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'org.grantSupportAccess'>) => data)
  .handler(({ data }) => fnStub('org.grantSupportAccess', data));

export const orgRevokeSupportAccess = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'org.revokeSupportAccess'>) => data)
  .handler(({ data }) => fnStub('org.revokeSupportAccess', data));
