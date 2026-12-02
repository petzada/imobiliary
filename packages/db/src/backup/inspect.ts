/// <reference types="node" />
// Retrato de um banco para conferir uma restauração: contagem e soma de cada tabela e o catálogo
// (donos, RLS, políticas, privilégios, funções e gatilhos).
import { escapeIdentifier, type Client } from 'pg';

export interface TableDigest {
  linhas: number;
  /** Soma dos hashes das linhas: não depende da ordem. */
  soma: string;
}

export interface DatabaseState {
  migracoes: string[];
  /** Por `esquema.tabela`. */
  tabelas: Record<string, TableDigest>;
  catalogo: string[];
  /** Esquemas fora o `public`, que todo banco novo já tem. */
  esquemas: string[];
  /** Objetos de outros papéis que não o dono do banco (a view pública e o desbloqueio). */
  donos: { esquema: string; papel: string }[];
}

const OURS = `n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'`;
/** Fora o que pertence a uma extensão (PostGIS e companhia), recriado por `CREATE EXTENSION`. */
const own = (catalog: string, oid: string) =>
  `NOT EXISTS (SELECT 1 FROM pg_depend e WHERE e.classid = '${catalog}'::regclass AND e.objid = ${oid} AND e.deptype = 'e')`;
/** O dono do banco vira `<dono>`; 0 é o PUBLIC. */
const who = (oid: string) =>
  `CASE WHEN ${oid} = 0 THEN 'PUBLIC' WHEN pg_get_userbyid(${oid}) = current_user THEN '<dono>' ELSE pg_get_userbyid(${oid})::text END`;
const grants = (label: string, acl: string, from: string, where: string) =>
  `SELECT concat_ws(' ', 'privilegio', ${label}, ${who('a.grantee')}, a.privilege_type) AS item
   FROM ${from} CROSS JOIN LATERAL aclexplode(${acl}) a WHERE ${where}`;

const RELATIONS = `pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace`;
const FUNCTIONS = `pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace`;
// Só tabelas, views e sequências: índices vão com a tabela, e o PostGIS do Neon deixa índices e
// tipos compostos próprios sem o vínculo com a extensão.
const ownRelation = `${OURS} AND ${own('pg_class', 'c.oid')} AND c.relkind IN ('r', 'p', 'v', 'm', 'S')`;
const ownFunction = `${OURS} AND ${own('pg_proc', 'p.oid')}`;
const relationName = `n.nspname || '.' || c.relname`;
const functionName = `n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'`;

const CATALOG = [
  `SELECT concat_ws(' ', 'esquema', n.nspname, ${who('n.nspowner')}) AS item
   FROM pg_namespace n WHERE ${OURS}`,
  `SELECT concat_ws(' ', 'extensao', extname) FROM pg_extension`,
  `SELECT concat_ws(' ', 'relacao', ${relationName}, c.relkind, ${who('c.relowner')}, c.relrowsecurity,
     c.reloptions::text, CASE WHEN c.relkind = 'v' THEN md5(pg_get_viewdef(c.oid)) END)
   FROM ${RELATIONS} WHERE ${ownRelation}`,
  `SELECT concat_ws(' ', 'coluna', ${relationName}, a.attname, format_type(a.atttypid, a.atttypmod),
     a.attnotnull, pg_get_expr(d.adbin, d.adrelid))
   FROM ${RELATIONS} JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
   LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
   WHERE ${ownRelation} AND c.relkind IN ('r', 'p', 'v')`,
  `SELECT concat_ws(' ', 'tipo', n.nspname || '.' || t.typname, string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder))
   FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace
   WHERE ${OURS} GROUP BY n.nspname, t.typname`,
  `SELECT concat_ws(' ', 'funcao', ${functionName}, ${who('p.proowner')}, p.prosecdef, p.provolatile,
     p.proconfig::text, md5(p.prosrc))
   FROM ${FUNCTIONS} WHERE ${ownFunction}`,
  `SELECT concat_ws(' ', 'restricao', ${relationName}, o.conname, pg_get_constraintdef(o.oid), o.convalidated)
   FROM pg_constraint o JOIN ${RELATIONS} ON c.oid = o.conrelid WHERE ${ownRelation}`,
  `SELECT concat_ws(' ', 'indice', pg_get_indexdef(i.indexrelid), i.indisvalid)
   FROM pg_index i JOIN ${RELATIONS} ON c.oid = i.indrelid WHERE ${ownRelation}`,
  `SELECT concat_ws(' ', 'gatilho', pg_get_triggerdef(g.oid), g.tgenabled)
   FROM pg_trigger g JOIN ${RELATIONS} ON c.oid = g.tgrelid WHERE NOT g.tgisinternal AND ${ownRelation}`,
  `SELECT concat_ws(' ', 'politica', schemaname || '.' || tablename, policyname, permissive, cmd,
     roles::text, qual, with_check) FROM pg_policies`,
  grants(`n.nspname`, `coalesce(n.nspacl, acldefault('n', n.nspowner))`, 'pg_namespace n', OURS),
  grants(
    relationName,
    `coalesce(c.relacl, acldefault(CASE WHEN c.relkind = 'S' THEN 's' ELSE 'r' END::"char", c.relowner))`,
    RELATIONS,
    ownRelation,
  ),
  grants(
    `${relationName} || '.' || t.attname`,
    't.attacl',
    `${RELATIONS} JOIN pg_attribute t ON t.attrelid = c.oid AND t.attacl IS NOT NULL`,
    ownRelation,
  ),
  grants(functionName, `coalesce(p.proacl, acldefault('f', p.proowner))`, FUNCTIONS, ownFunction),
].join(' UNION ALL ');

const OWNERS = `
  SELECT n.nspname AS esquema, pg_get_userbyid(c.relowner)::text AS papel FROM ${RELATIONS}
  WHERE ${ownRelation} AND pg_get_userbyid(c.relowner) <> current_user
  UNION SELECT n.nspname, pg_get_userbyid(p.proowner)::text FROM ${FUNCTIONS}
  WHERE ${ownFunction} AND pg_get_userbyid(p.proowner) <> current_user
  ORDER BY 1, 2`;

/** Rode dentro de uma transação: os ajustes de sessão abaixo valem só nela. */
export async function inspectDatabase(client: Client): Promise<DatabaseState> {
  // O texto das linhas e do catálogo precisa sair igual nos dois bancos.
  await client.query(
    `SET LOCAL search_path = pg_catalog; SET LOCAL TimeZone = 'UTC'; SET LOCAL DateStyle = 'ISO, YMD';
     SET LOCAL extra_float_digits = 1; SET LOCAL bytea_output = 'hex'`,
  );
  const catalog = await client.query<{ item: string }>(`${CATALOG} ORDER BY 1`);
  const names = await client.query<{ esquema: string; tabela: string }>(
    `SELECT n.nspname AS esquema, c.relname AS tabela FROM ${RELATIONS}
     WHERE ${ownRelation} AND c.relkind = 'r' ORDER BY 1, 2`,
  );
  const tabelas: Record<string, TableDigest> = {};
  for (const { esquema, tabela } of names.rows) {
    const { rows } = await client.query<{ linhas: string; soma: string }>(
      `SELECT count(*)::text AS linhas, coalesce(sum(hashtextextended(t::text, 0)::numeric), 0)::text AS soma
       FROM ONLY ${escapeIdentifier(esquema)}.${escapeIdentifier(tabela)} t`,
    );
    tabelas[`${esquema}.${tabela}`] = { linhas: Number(rows[0]!.linhas), soma: rows[0]!.soma };
  }
  const schemas = await client.query<{ nome: string }>(
    `SELECT n.nspname AS nome FROM pg_namespace n WHERE ${OURS} AND n.nspname <> 'public' ORDER BY 1`,
  );
  const owners = await client.query<DatabaseState['donos'][number]>(OWNERS);
  const applied = await client.query<{ tag: string }>(
    'SELECT tag FROM migracao.aplicada ORDER BY tag',
  );
  return {
    migracoes: applied.rows.map((row) => row.tag),
    tabelas,
    catalogo: catalog.rows.map((row) => row.item),
    esquemas: schemas.rows.map((row) => row.nome),
    donos: owners.rows,
  };
}

/** O que difere entre o retrato do backup e o do banco restaurado; vazio quando são iguais. */
export function stateDifferences(expected: DatabaseState, actual: DatabaseState): string[] {
  const differences: string[] = [];
  const tables = new Set([...Object.keys(expected.tabelas), ...Object.keys(actual.tabelas)]);
  for (const table of [...tables].sort()) {
    const [a, b] = [expected.tabelas[table], actual.tabelas[table]];
    if (a?.linhas !== b?.linhas || a?.soma !== b?.soma) {
      differences.push(
        `dados de ${table}: ${a?.linhas ?? '—'} linha(s) no backup, ${b?.linhas ?? '—'} no banco`,
      );
    }
  }
  const missing = (from: string[], other: string[]) => {
    const known = new Set(other);
    return from.filter((item) => !known.has(item));
  };
  differences.push(...missing(expected.catalogo, actual.catalogo).map((item) => `falta: ${item}`));
  differences.push(...missing(actual.catalogo, expected.catalogo).map((item) => `sobra: ${item}`));
  if (expected.migracoes.join() !== actual.migracoes.join())
    differences.push('migrações diferentes');
  return differences;
}
