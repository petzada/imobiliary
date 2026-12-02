// Server functions de sessão, usadas pelas telas de entrada (e pela guarda do painel, E09-06).
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';

import { configPublica } from './config';
import { comAuth, variaveis } from './requisicao';
import { lerSessao } from './sessao';

export const buscarConfigDeEntrada = createServerFn({ method: 'GET' }).handler(() =>
  configPublica(variaveis()),
);

export const buscarSessao = createServerFn({ method: 'GET' }).handler(() => {
  const request = getRequest();
  return comAuth(request, (auth) => lerSessao(auth, request.headers));
});
