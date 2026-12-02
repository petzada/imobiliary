// Padrão das server functions autenticadas (PRD §10.5.2, §19.6 item 8): sessão → organização →
// papel → transação com RLS. Sem APIs do Worker: os testes rodam este mesmo código. Uso no
// `README.md` desta pasta.
import {
  membership,
  organization,
  withOrg,
  withUser,
  type Database,
  type Transaction,
} from '@imobiliary/db';
import {
  ApiException,
  parseInput,
  SERVER_FUNCTIONS,
  type Access,
  type AccountStatus,
  type FnOutput,
  type FnParsed,
  type ServerFnName,
} from '@imobiliary/shared/contracts';
import { and, eq } from 'drizzle-orm';

import type { Auth } from '../auth/auth';
import { exigirAdminPlataforma, exigirSessao, type Sessao } from '../auth/sessao';
import { ehGestor, ehPapelAtivo, type Papel } from './papeis';

export interface Ambiente {
  auth: Auth;
  /** Login do papel `imobiliary_app`, nunca o do Better Auth nem o dono do banco. */
  db: Database;
  headers: Headers;
}

type NoBanco = <T>(run: (tx: Transaction) => Promise<T>) => Promise<T>;

export interface ContextoUsuario {
  sessao: Sessao;
  userId: string;
  /** Transação com o contexto do RLS. Use sempre o `tx` recebido. */
  noBanco: NoBanco;
}

export interface ContextoMembro extends ContextoUsuario {
  /** Organização selecionada na sessão, com o vínculo conferido. */
  orgId: string;
  papel: Papel;
  statusConta: AccountStatus;
  creciValidado: boolean;
}

export interface ContextoPlataforma {
  sessao: Sessao;
  userId: string;
}

export async function exigirUsuario({ auth, db, headers }: Ambiente): Promise<ContextoUsuario> {
  const sessao = await exigirSessao(auth, headers);
  const { userId } = sessao;
  return { sessao, userId, noBanco: (run) => withUser(db, userId, run) };
}

/** Vínculo ativo de `userId` em `orgId`, lido dentro da transação daquela organização. */
export async function conferirVinculo(
  tx: Transaction,
  { orgId, userId }: { orgId: string; userId: string },
  acesso: 'membro' | 'gestor',
) {
  const [vinculo] = await tx
    .select({
      papel: membership.papel,
      ativo: membership.ativo,
      statusConta: organization.statusConta,
      creciValidadoEm: organization.creciValidadoEm,
    })
    .from(membership)
    .innerJoin(organization, eq(organization.id, membership.orgId))
    .where(and(eq(membership.orgId, orgId), eq(membership.userId, userId)));
  if (!vinculo?.ativo || !ehPapelAtivo(vinculo.papel)) {
    throw new ApiException('sem_permissao', 'Você não participa desta organização');
  }
  if (acesso === 'gestor' && !ehGestor(vinculo.papel)) throw new ApiException('sem_permissao');
  return {
    papel: vinculo.papel,
    statusConta: vinculo.statusConta,
    creciValidado: vinculo.creciValidadoEm !== null,
  };
}

export async function exigirMembro(
  { auth, db, headers }: Ambiente,
  acesso: 'membro' | 'gestor' = 'membro',
): Promise<ContextoMembro> {
  const sessao = await exigirSessao(auth, headers);
  const { userId, organizacaoId: orgId } = sessao;
  if (!orgId) throw new ApiException('sem_permissao', 'Escolha uma organização');
  const ids = { orgId, userId };
  const vinculo = await withOrg(db, ids, (tx) => conferirVinculo(tx, ids, acesso));
  return {
    sessao,
    ...ids,
    ...vinculo,
    // Confere de novo na mesma transação: o vínculo pode ter caído no meio da requisição.
    noBanco: (run) =>
      withOrg(db, ids, async (tx) => {
        await conferirVinculo(tx, ids, acesso);
        return run(tx);
      }),
  };
}

export async function exigirPlataforma({ auth, headers }: Ambiente): Promise<ContextoPlataforma> {
  const sessao = await exigirAdminPlataforma(auth, headers);
  return { sessao, userId: sessao.userId };
}

export type Manipulador<C, K extends ServerFnName> = (
  contexto: C,
  entrada: FnParsed<K>,
) => Promise<FnOutput<K>>;

/** O nível de acesso vem do contrato; quem implementa não escolhe nem esquece. */
async function conforme<C, K extends ServerFnName>(
  nome: K,
  data: unknown,
  aceitos: readonly Access[],
  exigir: (acesso: Access) => Promise<C>,
  manipular: Manipulador<C, K>,
): Promise<FnOutput<K>> {
  const { acesso, input, output } = SERVER_FUNCTIONS[nome];
  if (!aceitos.includes(acesso)) {
    throw new Error(`${nome} é de acesso "${acesso}": use o executor desse nível`);
  }
  const contexto = await exigir(acesso);
  const entrada = parseInput(input, data) as FnParsed<K>;
  // A saída passa pelo contrato: campo a mais não chega ao navegador.
  return output.parse(await manipular(contexto, entrada)) as FnOutput<K>;
}

export function comoUsuario<K extends ServerFnName>(
  ambiente: Ambiente,
  nome: K,
  data: unknown,
  manipular: Manipulador<ContextoUsuario, K>,
) {
  return conforme(nome, data, ['usuario'], () => exigirUsuario(ambiente), manipular);
}

export function comoMembro<K extends ServerFnName>(
  ambiente: Ambiente,
  nome: K,
  data: unknown,
  manipular: Manipulador<ContextoMembro, K>,
) {
  const exigir = (acesso: Access) =>
    exigirMembro(ambiente, acesso === 'gestor' ? 'gestor' : 'membro');
  return conforme(nome, data, ['membro', 'gestor'], exigir, manipular);
}

export function comoPlataforma<K extends ServerFnName>(
  ambiente: Ambiente,
  nome: K,
  data: unknown,
  manipular: Manipulador<ContextoPlataforma, K>,
) {
  return conforme(nome, data, ['plataforma'], () => exigirPlataforma(ambiente), manipular);
}
