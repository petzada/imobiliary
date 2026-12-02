// Toda consulta do produto passa por aqui: transação explícita com o contexto do RLS
// (`set_config(..., true)` = `SET LOCAL`, então nada sobra na conexão que volta ao pool).
// Sem APIs de Node: roda nos Workers.
import { Id } from '@imobiliary/shared/contracts';
import type { AccountStatus } from '@imobiliary/shared/contracts';
import { is, sql } from 'drizzle-orm';
import { PgTransaction } from 'drizzle-orm/pg-core';
import type { Database } from './client';

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type Run<T> = (tx: Transaction) => Promise<T>;

/** Papéis do banco (migração 0002). Cada string de conexão é um login membro de um deles. */
export const DB_ROLES = {
  app: 'imobiliary_app',
  public: 'imobiliary_public',
  auth: 'imobiliary_auth',
  jobs: 'imobiliary_jobs',
  admin: 'imobiliary_admin',
} as const;

/** Domínio sob o qual ficam as vitrines `{slug}.…` (D16). */
export const BASE_DOMAIN = 'imobiliary.com.br';

const busyConnections = new WeakSet<object>();

async function transaction<T>(db: Database, run: Run<T>, accessMode?: 'read only'): Promise<T> {
  // Num savepoint, o `SET LOCAL` continuaria valendo na transação de fora.
  if (is(db, PgTransaction)) throw new Error('Abra o contexto no banco, não numa transação.');
  const client = (db as { $client?: object }).$client;
  // Um `Pool` dá uma conexão por transação. Numa conexão única, duas transações simultâneas se
  // misturariam e uma enxergaria a organização da outra.
  const single = client && !('totalCount' in client) ? client : undefined;
  if (single) {
    if (busyConnections.has(single)) {
      throw new Error('Esta conexão já tem uma transação aberta: use um Pool.');
    }
    busyConnections.add(single);
  }
  try {
    return await db.transaction(run, accessMode && { accessMode });
  } finally {
    if (single) busyConnections.delete(single);
  }
}

interface Context {
  orgId?: string;
  userId?: string;
  global?: boolean;
}

/** Define o contexto e recusa conexão que não seja do papel esperado (o dono ignora o RLS). */
async function enter(tx: Transaction, role: string, context: Context) {
  const { rows } = await tx.execute<{ seguro: boolean }>(sql`
    SELECT set_config('app.org_id', ${context.orgId ?? ''}, true),
           set_config('app.user_id', ${context.userId ?? ''}, true),
           set_config('app.escopo', ${context.global ? 'global' : ''}, true),
           set_config('app.auditoria', '', true),
           pg_has_role(session_user, ${role}::name, 'USAGE') AND NOT EXISTS (
             SELECT 1 FROM pg_roles WHERE rolname = session_user AND (rolsuper OR rolbypassrls)
           ) AS seguro`);
  if (!rows[0]?.seguro) {
    throw new Error(`A conexão não é um login do papel ${role}, ou ignora o RLS.`);
  }
}

function scoped<T>(db: Database, role: string, context: Context, run: Run<T>) {
  return transaction(db, async (tx) => {
    await enter(tx, role, context);
    return run(tx);
  });
}

/**
 * Painel e escritas da vitrine: enxerga e grava só a organização `orgId`, que vem da sessão ou
 * do host, nunca de um campo enviado pelo cliente. Use `tx`, não `db`, dentro de `run`.
 */
export async function withOrg<T>(
  db: Database,
  { orgId, userId }: { orgId: string; userId?: string },
  run: Run<T>,
): Promise<T> {
  const context = { orgId: Id.parse(orgId), userId: userId && Id.parse(userId) };
  return scoped(db, DB_ROLES.app, context, run);
}

/** Pessoa logada ainda sem organização (perfil, aceite de termos, aparelho para avisos). */
export async function withUser<T>(db: Database, userId: string, run: Run<T>): Promise<T> {
  return scoped(db, DB_ROLES.app, { userId: Id.parse(userId) }, run);
}

export interface HostOrg {
  orgId: string;
  slug: string;
  statusConta: AccountStatus;
  creciValidado: boolean;
}

async function findByHost(tx: Transaction, host: string, baseDomain: string) {
  const { rows } = await tx.execute<{
    org_id: string;
    slug: string;
    status_conta: AccountStatus;
    creci_validado: boolean;
  }>(sql`SELECT * FROM app.org_por_host(${host}, ${baseDomain})`);
  const row = rows[0];
  if (!row) return null;
  const org: HostOrg = {
    orgId: row.org_id,
    slug: row.slug,
    statusConta: row.status_conta,
    creciValidado: row.creci_validado,
  };
  return org;
}

/** Organização que atende o `Host` (subdomínio ou domínio próprio ativo), ou `null`. */
export function resolveHost(db: Database, host: string, baseDomain = BASE_DOMAIN) {
  return scoped(db, DB_ROLES.app, {}, (tx) => findByHost(tx, host, baseDomain));
}

/** Organização dona deste token de feed (RF-48), ou `null`. Depois, leia com `withOrg`. */
export function resolveFeedToken(db: Database, token: string): Promise<string | null> {
  return scoped(db, DB_ROLES.app, {}, async (tx) => {
    const { rows } = await tx.execute<{ org_id: string | null }>(
      sql`SELECT app.org_por_feed(${token}) AS org_id`,
    );
    return rows[0]?.org_id ?? null;
  });
}

/**
 * Leitura pública: resolve o host e baixa para o papel `imobiliary_public`, somente leitura, que
 * não alcança tabelas de imóveis, leads nem nada fora do que a vitrine mostra (RNF-20).
 * Devolve `null` para host desconhecido. O bloqueio por estado da conta é de quem chama.
 */
export function withPublicHost<T>(
  db: Database,
  host: string,
  run: (tx: Transaction, org: HostOrg) => Promise<T>,
  { baseDomain = BASE_DOMAIN } = {},
): Promise<T | null> {
  return transaction(
    db,
    async (tx) => {
      await enter(tx, DB_ROLES.app, {});
      const org = await findByHost(tx, host, baseDomain);
      if (!org) return null;
      await tx.execute(
        sql`SELECT set_config('app.org_id', ${org.orgId}, true), set_config('role', ${DB_ROLES.public}, true)`,
      );
      return run(tx, org);
    },
    'read only',
  );
}

/**
 * Jobs de fila e cron. O escopo é sempre explícito: uma organização, ou `'global'` para dados
 * sem organização (mapa, caches, webhooks, avisos da plataforma).
 */
export async function withJob<T>(
  db: Database,
  scope: { orgId: string } | 'global',
  run: Run<T>,
): Promise<T> {
  const context = scope === 'global' ? { global: true } : { orgId: Id.parse(scope.orgId) };
  return scoped(db, DB_ROLES.jobs, context, run);
}

/** Para varreduras: liste e processe cada organização com `withJob(db, { orgId }, …)`. */
export function listJobOrganizations(db: Database) {
  return withJob(db, 'global', async (tx) => {
    const { rows } = await tx.execute<{ org_id: string; status_conta: AccountStatus }>(
      sql`SELECT * FROM app.organizacoes()`,
    );
    return rows.map((row) => ({ orgId: row.org_id, statusConta: row.status_conta }));
  });
}

export interface AdminAccess {
  adminId: string;
  /** Vira `admin.<action>` no log de auditoria. */
  action: string;
  orgId?: string;
  target?: string;
  /** Sem dados pessoais. */
  data?: Record<string, unknown>;
  ipHash?: string;
}

/**
 * Administração da plataforma. Grava a auditoria e só então abre o acesso, na mesma transação;
 * não alcança leads nem outros dados pessoais de clientes (para isso, `withSupport`).
 */
export function withAdmin<T>(db: Database, access: AdminAccess, run: Run<T>) {
  const { adminId, action, orgId, target, data, ipHash } = access;
  return scoped(db, DB_ROLES.admin, {}, async (tx) => {
    await tx.execute(sql`SELECT app.iniciar_admin(${adminId}, ${action}, ${orgId ?? null},
      ${target ?? null}, ${data ? JSON.stringify(data) : null}::jsonb, ${ipHash ?? null})`);
    return run(tx);
  });
}

/** Suporte (RF-91): leitura de uma organização que consentiu (`support_grant`), auditada. */
export function withSupport<T>(
  db: Database,
  access: { adminId: string; orgId: string; reason: string; ipHash?: string },
  run: Run<T>,
) {
  const { adminId, orgId, reason, ipHash } = access;
  return scoped(db, DB_ROLES.admin, {}, async (tx) => {
    await tx.execute(
      sql`SELECT app.iniciar_suporte(${adminId}, ${orgId}, ${reason}, ${ipHash ?? null})`,
    );
    return run(tx);
  });
}
