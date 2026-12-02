// Server functions de conta fora do §10.5.2: contexto das guardas, criar e trocar de
// organização. As do contrato ficam em `functions.ts`.
import { redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';

import { origemDoPainel } from '../auth/config';
import { variaveis } from '../auth/requisicao';
import { destinoSeguro, temCookieDeSessao } from '../auth/regras';
import { lerSessao } from '../auth/sessao';
import { contextoDoPainel, criarOrganizacao, trocarOrganizacao } from './contas';
import type { NovaOrganizacao, TrocaDeOrganizacao } from './entradas';
import { comAmbiente } from './servidor';

/** Sem cookie não há sessão: responde sem abrir o banco. */
const semCookie = () => !temCookieDeSessao(getRequest().headers.get('cookie'));

export const buscarPainel = createServerFn({ method: 'POST' })
  .validator((data: { caminho: string }) => data)
  .handler(({ data }) => {
    const vars = variaveis();
    // Domínio próprio de cliente não autentica: o painel fica no domínio raiz.
    if (vars.BETTER_AUTH_URL && !origemDoPainel(vars, new URL(getRequest().url))) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- é a API do roteador
      throw redirect({ href: new URL(destinoSeguro(data.caminho), vars.BETTER_AUTH_URL).href });
    }
    return semCookie() ? null : comAmbiente('painel', contextoDoPainel);
  });

export type AcessoAdmin = 'liberado' | 'entrar' | 'duas_etapas' | 'negado';

export const buscarAcessoAdmin = createServerFn({ method: 'POST' }).handler(
  (): Promise<AcessoAdmin> | AcessoAdmin => {
    if (semCookie()) return 'entrar';
    return comAmbiente('admin', async ({ auth, headers }) => {
      const sessao = await lerSessao(auth, headers);
      if (!sessao) return 'entrar';
      if (!sessao.adminPlataforma) return 'negado';
      return sessao.doisFatores ? 'liberado' : 'duas_etapas';
    });
  },
);

export const criarMinhaOrganizacao = createServerFn({ method: 'POST' })
  .validator((data: NovaOrganizacao) => data)
  .handler(({ data }) => comAmbiente('criarOrganizacao', (amb) => criarOrganizacao(amb, data)));

export const trocarMinhaOrganizacao = createServerFn({ method: 'POST' })
  .validator((data: TrocaDeOrganizacao) => data)
  .handler(({ data }) => comAmbiente('trocarOrganizacao', (amb) => trocarOrganizacao(amb, data)));
