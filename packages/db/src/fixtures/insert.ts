// Grava e apaga fixtures. Precisa da conexão do dono do banco (a `DATABASE_URL` ou o banco de
// teste): cria organizações já validadas, o que a aplicação e o Better Auth não podem fazer.
import { getTableColumns, inArray, like, or, sql, type SQL } from 'drizzle-orm';
import type { PgTable, PgUpdateSetSource } from 'drizzle-orm/pg-core';
import type { Database } from '../client';
import * as schema from '../schema';
import { FIXTURE_ID_PREFIX } from './abc';
import type { FixtureOrg } from './types';

type Executor = Pick<Database, 'insert' | 'execute'>;

/** Linhas por `INSERT`: o protocolo aceita 65.535 parâmetros. */
const CHUNK = 1000;

export function chunks<T>(rows: readonly T[], size = CHUNK): T[][] {
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, i) =>
    rows.slice(i * size, (i + 1) * size),
  );
}

const date = (value: string | null) => (value === null ? null : new Date(value));

function listingRow({
  origemImport,
  publicadoEm,
  confirmadoEm,
  alertaDisponibilidadeEm,
  vendidoEm,
  excluidoEm,
  criadoEm,
  atualizadoEm,
  ...listing
}: FixtureOrg['listings'][number]): typeof schema.listing.$inferInsert {
  return {
    ...listing,
    // Quem calcula é o gatilho do banco.
    geomPublica: undefined,
    importFonte: origemImport?.fonte ?? null,
    importIdExterno: origemImport?.idExterno ?? null,
    localizacaoConfirmadaEm: date(publicadoEm),
    publicadoEm: date(publicadoEm),
    confirmadoEm: date(confirmadoEm),
    alertaDisponibilidadeEm: date(alertaDisponibilidadeEm),
    vendidoEm: date(vendidoEm),
    excluidoEm: date(excluidoEm),
    criadoEm: new Date(criadoEm),
    atualizadoEm: new Date(atualizadoEm),
  };
}

/** `SET coluna = excluded.coluna` para todas as colunas informadas, menos o id. */
function overwrite<T extends PgTable>(table: T, row: object): PgUpdateSetSource<T> {
  const columns = getTableColumns(table);
  const entries = Object.keys(row)
    .filter((key) => key !== 'id')
    .map((key) => [key, sql.raw(`excluded."${columns[key]!.name}"`)]);
  return Object.fromEntries(entries) as PgUpdateSetSource<T>;
}

async function write(db: Executor, orgs: FixtureOrg[]) {
  const all = <T>(rows: (org: FixtureOrg) => T[]) => orgs.flatMap(rows);
  const users = all((org) =>
    org.users.map(({ creci, ...user }) => ({
      ...user,
      emailVerificado: true,
      creci: creci.numero,
      creciUf: creci.uf,
    })),
  );
  // A pessoa pode ter sobrado de uma execução anterior (com sessão e senha do Better Auth).
  for (const rows of chunks(users)) {
    await db
      .insert(schema.user)
      .values(rows)
      .onConflictDoUpdate({ target: schema.user.id, set: overwrite(schema.user, rows[0]!) });
  }
  const organizations = orgs.map(({ organization: { creci, ...org } }) => ({
    ...org,
    creciNumero: creci.numero,
    creciUf: creci.uf,
    creciTipo: creci.tipo,
  }));
  for (const rows of chunks(organizations)) await db.insert(schema.organization).values(rows);

  const scoped = <T>(rows: (org: FixtureOrg) => T[]) =>
    orgs.flatMap((org) => rows(org).map((row) => ({ ...row, orgId: org.organization.id })));
  for (const rows of chunks(scoped((org) => org.memberships))) {
    await db.insert(schema.membership).values(rows);
  }
  for (const rows of chunks(all((org) => org.listings.map(listingRow)))) {
    await db.insert(schema.listing).values(rows);
  }
  const photos = scoped((org) => org.photos.map((p) => ({ ...p, status: 'pronta' as const })));
  for (const rows of chunks(photos)) await db.insert(schema.listingPhoto).values(rows);
  const leads = scoped((org) =>
    org.leads.map((lead) => ({ ...lead, ultimoContatoEm: lead.criadoEm })),
  );
  for (const rows of chunks(leads)) await db.insert(schema.lead).values(rows);
  for (const rows of chunks(scoped((org) => org.leadEvents))) {
    await db.insert(schema.leadEvent).values(rows);
  }
  for (const rows of chunks(scoped((org) => org.visits))) {
    await db.insert(schema.visit).values(rows);
  }
}

export interface InsertSummary {
  organizacoes: number;
  imoveis: number;
}

/** Grava em lotes; aceita um gerador (`loadFixtures`). Ids repetidos de organização falham. */
export async function insertFixtures(
  db: Executor,
  orgs: Iterable<FixtureOrg>,
): Promise<InsertSummary> {
  const summary = { organizacoes: 0, imoveis: 0 };
  let batch: FixtureOrg[] = [];
  let pending = 0;
  const flush = async () => {
    if (batch.length > 0) await write(db, batch);
    batch = [];
    pending = 0;
  };
  for (const org of orgs) {
    batch.push(org);
    pending += org.listings.length;
    summary.organizacoes += 1;
    summary.imoveis += org.listings.length;
    if (pending >= CHUNK || batch.length >= CHUNK) await flush();
  }
  await flush();
  return summary;
}

/** Tabelas que impedem apagar a organização em cascata, na ordem em que podem ser esvaziadas. */
const BEFORE_ORG = [
  'location_unlock',
  'visit',
  'lead_event',
  'lead',
  'report',
  'import_item',
  'ai_job',
  'usage_daily',
  'invoice',
  'subscription',
  'listing',
];

/**
 * Apaga as organizações de fixture (ids `fix-…`) e as de `extraOrgIds`, com tudo o que há nelas,
 * e as pessoas de fixture que ficarem sem vínculo. Nenhuma outra organização é tocada.
 */
export async function removeFixtures(db: Executor, extraOrgIds: string[] = []) {
  const pattern = `${FIXTURE_ID_PREFIX}%`;
  const target = (column: SQL) =>
    or(like(column, pattern), extraOrgIds.length ? inArray(column, extraOrgIds) : undefined)!;
  for (const table of BEFORE_ORG) {
    await db.execute(sql`DELETE FROM ${sql.identifier(table)} WHERE ${target(sql`org_id`)}`);
  }
  await db.execute(sql`DELETE FROM organization WHERE ${target(sql`id`)}`);
  await db.execute(sql`
    DELETE FROM "user" u WHERE u.id LIKE ${pattern}
      AND NOT EXISTS (SELECT 1 FROM membership m WHERE m.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM listing l WHERE l.responsavel_id = u.id)`);
}
