// Server functions de sessão, usadas pelas telas de entrada (e pela guarda do painel, E09-06).
import { redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';

import { configPublica, origemDoPainel } from './config';
import { comAuth, variaveis } from './requisicao';
import { lerSessao } from './sessao';

export const buscarConfigDeEntrada = createServerFn({ method: 'GET' }).handler(() => {
  const vars = variaveis();
  const url = new URL(getRequest().url);
  // Em domínio próprio de cliente, a entrada é no domínio raiz.
  if (vars.BETTER_AUTH_URL && !origemDoPainel(vars, url)) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- é a API do roteador
    throw redirect({ href: new URL('/entrar', vars.BETTER_AUTH_URL).href });
  }
  return configPublica(vars, url);
});

export const buscarSessao = createServerFn({ method: 'GET' }).handler(() => {
  const request = getRequest();
  return comAuth(request, (auth) => lerSessao(auth, request.headers));
});
