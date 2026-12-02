import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrateUp, readMigrations, rollback } from '../src/migrator';
import { createTestDatabase, type TestDatabase } from '../src/testing';

const migrations = readMigrations();
const tags = migrations.map((m) => m.tag);

/** Tudo o que uma migração pode criar, fora do histórico em `migracao`. */
async function catalog({ pool }: TestDatabase) {
  const { rows } = await pool.query<{ item: string }>(`
    WITH ns AS (
      SELECT oid, nspname FROM pg_namespace
      WHERE nspname !~ '^pg_' AND nspname NOT IN ('information_schema', 'migracao')
    )
    SELECT 'schema ' || nspname AS item FROM ns
    UNION ALL SELECT 'relacao ' || nspname || '.' || relname FROM pg_class JOIN ns ON ns.oid = relnamespace
    UNION ALL SELECT 'tipo ' || nspname || '.' || typname FROM pg_type JOIN ns ON ns.oid = typnamespace
    UNION ALL SELECT 'funcao ' || nspname || '.' || proname FROM pg_proc JOIN ns ON ns.oid = pronamespace
    UNION ALL SELECT 'extensao ' || extname FROM pg_extension
    UNION ALL SELECT 'politica ' || tablename || '.' || policyname FROM pg_policies
    UNION ALL SELECT 'rls ' || nspname || '.' || relname FROM pg_class JOIN ns ON ns.oid = relnamespace
      WHERE relrowsecurity
    UNION ALL SELECT 'gatilho ' || tgname FROM pg_trigger WHERE NOT tgisinternal
    UNION ALL SELECT 'privilegio ' || relname || ' ' || pg_get_userbyid(p.grantee) || ' ' || p.privilege_type
      FROM pg_class JOIN ns ON ns.oid = relnamespace, aclexplode(relacl) p
      WHERE pg_get_userbyid(p.grantee) LIKE 'imobiliary%'
    UNION ALL SELECT 'coluna ' || relname || '.' || attname || ' ' || pg_get_userbyid(p.grantee) || ' ' || p.privilege_type
      FROM pg_attribute JOIN pg_class c ON c.oid = attrelid JOIN ns ON ns.oid = c.relnamespace,
      aclexplode(attacl) p WHERE pg_get_userbyid(p.grantee) LIKE 'imobiliary%'
    ORDER BY 1`);
  return rows.map((r) => r.item);
}

describe('migrações', () => {
  let database: TestDatabase;
  let empty: string[];

  beforeAll(async () => {
    database = await createTestDatabase({ migrate: false });
    empty = await catalog(database);
  });
  afterAll(() => database?.drop());

  it('aplica tudo, desfaz uma a uma até o banco vazio e aplica de novo', async () => {
    expect(await migrateUp(database.url)).toEqual(tags);
    const full = await catalog(database);
    expect(full).toEqual(
      expect.arrayContaining(['extensao postgis', 'extensao pg_trgm', 'extensao unaccent']),
    );
    expect(await migrateUp(database.url)).toEqual([]);

    for (const tag of [...tags].reverse()) {
      expect(await rollback(database.url)).toEqual([tag]);
    }
    expect(await catalog(database)).toEqual(empty);
    expect(await rollback(database.url)).toEqual([]);

    expect(await migrateUp(database.url)).toEqual(tags);
    expect(await catalog(database)).toEqual(full);
  });

  it('não duplica quando duas execuções concorrem', async () => {
    await rollback(database.url, 'all');
    const [a, b] = await Promise.all([migrateUp(database.url), migrateUp(database.url)]);
    expect([...a, ...b].sort()).toEqual(tags);
  });

  it('recusa migração editada depois de aplicada', async () => {
    const edited = migrations.map((m, i) => (i === 0 ? { ...m, hash: 'outro' } : m));
    await expect(migrateUp(database.url, edited)).rejects.toThrow(/mudou depois de aplicada/);
  });

  it('desfaz a transação inteira quando uma migração falha', async () => {
    const broken = {
      tag: '9999_quebrada',
      up: 'CREATE TABLE sobra (id int); SELECT 1/0;',
      down: '',
      hash: 'x',
    };
    await expect(migrateUp(database.url, [...migrations, broken])).rejects.toThrow(/division/);
    expect(await catalog(database)).not.toContain('relacao public.sobra');
  });
});
