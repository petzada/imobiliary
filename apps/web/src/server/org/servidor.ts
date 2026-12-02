// Ligação do padrão (`acesso.ts`) com o Worker. É o que os `functions.ts` de cada domínio
// importam; uso no `README.md` desta pasta.
import '@tanstack/react-start/server-only';
import { createDatabase, type Database } from '@imobiliary/db';
import { log } from '@imobiliary/observability';
import { ApiException, type ServerFnName } from '@imobiliary/shared/contracts';
import { getRequest } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { Pool } from 'pg';

import { comAuth } from '../auth/requisicao';
import { isExpected } from '../observability/report';
import {
  comoMembro,
  comoPlataforma,
  comoUsuario,
  type Ambiente,
  type ContextoMembro,
  type ContextoPlataforma,
  type ContextoUsuario,
  type Manipulador,
} from './acesso';

export type AmbienteDoServidor = Ambiente & { authDb: Database };

/**
 * Autenticação e banco da requisição atual. Erro inesperado sai como `erro_interno`: a mensagem
 * do `pg` pode trazer dados, então só o tipo vai para o log.
 */
export async function comAmbiente<T>(
  rotulo: string,
  usar: (ambiente: AmbienteDoServidor) => Promise<T>,
): Promise<T> {
  const request = getRequest();
  try {
    return await comAuth(request, async (auth, authDb) => {
      // Login do papel da aplicação (RLS). Uma conexão por requisição, como na autenticação.
      const pool = new Pool({ connectionString: env.HYPERDRIVE.connectionString, max: 3 });
      pool.on('error', () => undefined);
      try {
        return await usar({ auth, authDb, db: createDatabase(pool), headers: request.headers });
      } finally {
        await pool.end();
      }
    });
  } catch (erro) {
    // Respostas do contrato e desvios do roteador (`redirect`, `notFound`) passam como estão.
    if (erro instanceof ApiException || isExpected(erro)) throw erro;
    const tipo = erro instanceof Error ? erro.name : typeof erro;
    log.error({ outcome: 'painel-falhou', funcao: rotulo, error: tipo });
    // A captura global (E01-04) registra a falha com a pilha de origem, sem a mensagem.
    const falha = new ApiException('erro_interno');
    const quadros = erro instanceof Error ? erro.stack?.match(/^\s+at .+$/gm) : null;
    if (quadros) falha.stack = [`${falha.name}: ${falha.message}`, ...quadros].join('\n');
    throw falha;
  }
}

/** Acesso `usuario`: logado, com ou sem organização. */
export function fnDoUsuario<K extends ServerFnName>(
  nome: K,
  data: unknown,
  manipular: Manipulador<ContextoUsuario, K>,
) {
  return comAmbiente(nome, (ambiente) => comoUsuario(ambiente, nome, data, manipular));
}

/** Acessos `membro` e `gestor`: organização da sessão, vínculo e papel conferidos. */
export function fnDaOrganizacao<K extends ServerFnName>(
  nome: K,
  data: unknown,
  manipular: Manipulador<ContextoMembro, K>,
) {
  return comAmbiente(nome, (ambiente) => comoMembro(ambiente, nome, data, manipular));
}

/** Acesso `plataforma`: admin com a verificação em duas etapas. */
export function fnDaPlataforma<K extends ServerFnName>(
  nome: K,
  data: unknown,
  manipular: Manipulador<ContextoPlataforma, K>,
) {
  return comAmbiente(nome, (ambiente) => comoPlataforma(ambiente, nome, data, manipular));
}
