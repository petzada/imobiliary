// Ligação com o Worker: variáveis, Hyperdrive e uma conexão por requisição (Workers não
// reaproveitam E/S entre requisições).
import { createDatabase, type Database } from '@imobiliary/db';
import { apiError, ApiException } from '@imobiliary/shared/contracts';
import { env, waitUntil } from 'cloudflare:workers';
import { Pool } from 'pg';

import { criarAuth, type Auth } from './auth';
import { criarCaptcha } from './captcha';
import { credenciaisGoogle, enderecos, type VariaveisAuth } from './config';
import { criarMailer } from './email';

export const variaveis = () => env as unknown as VariaveisAuth;

export async function comAuth<T>(
  request: Request,
  usar: (auth: Auth, db: Database) => Promise<T>,
): Promise<T> {
  const vars = variaveis();
  const url = new URL(request.url);
  const { local, segredo, baseURL } = enderecos(vars, url);
  // Login do papel `imobiliary_auth`: contas e sessões, e nada das organizações (E02-02).
  const { HYPERDRIVE_AUTH } = env as unknown as { HYPERDRIVE_AUTH: { connectionString: string } };
  const pool = new Pool({ connectionString: HYPERDRIVE_AUTH.connectionString, max: 5 });
  pool.on('error', () => undefined);
  const pendentes: Promise<unknown>[] = [];
  try {
    const db = createDatabase(pool);
    const auth = criarAuth({
      db,
      segredo,
      baseURL,
      mailer: criarMailer(vars, local),
      captcha: criarCaptcha(vars, local),
      google: credenciaisGoogle(vars, url),
      emSegundoPlano: (tarefa) => void pendentes.push(tarefa),
    });
    return await usar(auth, db);
  } finally {
    // Os e-mails saem depois da resposta; a conexão fecha quando eles terminam.
    const fechar = Promise.allSettled(pendentes).then(() => pool.end());
    if (pendentes.length > 0) waitUntil(fechar);
    else await fechar;
  }
}

/** Atende `/api/auth/*`. */
export async function atenderAuth(request: Request): Promise<Response> {
  try {
    const resposta = await comAuth(request, (auth) => auth.handler(request));
    const saida = new Response(resposta.body, resposta);
    saida.headers.set('cache-control', 'no-store');
    return saida;
  } catch (erro) {
    if (erro instanceof ApiException) {
      return Response.json(erro.body, { status: erro.status });
    }
    console.error(`[auth] ${erro instanceof Error ? erro.name : 'erro'}`);
    return Response.json(apiError('erro_interno'), { status: 500 });
  }
}
