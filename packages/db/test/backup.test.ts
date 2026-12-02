// Backup e restauração (E02-07, RNF-11): `pg_dump` e `pg_restore` de verdade, num banco temporário.
// Precisa do cliente do PostgreSQL 17 (`pnpm db:pg-tools`).
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withPublicHost } from '../src';
import {
  applyRetention,
  backupId,
  backupKey,
  daily,
  entriesByRole,
  logNotifier,
  MemoryBackupStore,
  nextRun,
  openLocalBackupStore,
  readManifest,
  restorableEntries,
  restoreBackup,
  runBackup,
  type BackupAlert,
  type BackupManifest,
} from '../src/backup';
import { readMigrations } from '../src/migrator';
import * as schema from '../src/schema';
import { connectAs, createTestDatabase, openTestDatabase, type TestDatabase } from '../src/testing';
import { seedOrg, type SeededOrg } from './fixtures';

const DAY = 86_400_000;
const temp = mkdtempSync(join(tmpdir(), 'imobiliary-backup-teste-'));
const restoredName = () => `imobiliary_test_restore_${randomBytes(4).toString('hex')}`;

let owner: TestDatabase;
let a: SeededOrg;
const store = new MemoryBackupStore();
const alerts: BackupAlert[] = [];
const notifier = {
  notify: (alert: BackupAlert) => {
    alerts.push(alert);
    return Promise.resolve();
  },
};
const created: string[] = [];

const backup = (databaseUrl = () => owner.url) =>
  runBackup({ databaseUrl, openStore: () => Promise.resolve(store), notifier });
const databaseExists = async (name: string) =>
  (await owner.pool.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])).rowCount === 1;
const urlOf = (database: string) => {
  const url = new URL(owner.url);
  url.pathname = `/${database}`;
  return url.toString();
};

beforeAll(async () => {
  owner = await createTestDatabase();
  a = await seedOrg(owner.db, 'a');
  const listing = { orgId: a.orgId, responsavelId: a.userId, status: 'publicado' as const };
  const geom = { lon: -46.531234, lat: -23.663456 };
  await owner.db.insert(schema.listing).values(
    ['aproximada', 'exata', 'rua'].map((nivel, i) => ({
      ...listing,
      codigo: `GEO${i}`,
      titulo: 'Apartamento com ação, vírgula e "aspas"',
      preco: 500000,
      publicadoEm: new Date(),
      geom,
      nivelLocalizacao: nivel as 'exata',
    })),
  );
});

afterAll(async () => {
  for (const name of created) {
    await owner?.pool.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  }
  await owner?.drop();
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

describe('backup e restauração', { timeout: 300_000 }, () => {
  let manifest: BackupManifest;

  it('gera o dump comprimido e o manifesto, com o esquema app', async () => {
    const done = await backup();
    expect(alerts).toEqual([]);
    expect(await store.keys('db/')).toEqual([
      backupKey(done.id, 'dump.pgc'),
      backupKey(done.id, 'manifest.json'),
    ]);
    manifest = await readManifest(store);
    // Assinatura do formato `custom` do `pg_dump`, que já é comprimido.
    const dump = (await store.get(backupKey(done.id, 'dump.pgc')))!;
    expect(new TextDecoder().decode(dump.slice(0, 5))).toBe('PGDMP');
    expect(manifest.tabelas['app.sal_localizacao']!.linhas).toBe(1);
    expect(manifest.tabelas['app.ancora_localizacao']!.linhas).toBeGreaterThan(0);
    expect(manifest.tabelas['public.listing']!.linhas).toBe(4);
    expect(manifest.migracoes).toEqual(readMigrations().map((m) => m.tag));
    expect(manifest.donos).toEqual([{ esquema: 'vitrine', papel: 'imobiliary_vitrine' }]);
    expect(Object.keys(manifest.tabelas)).not.toContain('public.spatial_ref_sys');
  });

  it('restaura num banco novo, igual em dados, catálogo, segredo e isolamento', async () => {
    const name = restoredName();
    created.push(name);
    const done = await restoreBackup({ store, serverUrl: owner.url, database: name });
    expect(done).toMatchObject({ id: manifest.id, database: name });
    expect(done.linhas).toBeGreaterThan(30);

    const restored = openTestDatabase(urlOf(name));
    const app = await connectAs(urlOf(name), 'app');
    try {
      const salt = 'SELECT encode(sal, $$hex$$) AS sal FROM app.sal_localizacao';
      expect((await restored.pool.query(salt)).rows).toEqual((await owner.pool.query(salt)).rows);

      // Com o segredo e as âncoras de volta, recalcular dá exatamente os mesmos pontos.
      const points = 'SELECT id, ST_AsText(geom_publica) AS p FROM listing ORDER BY id';
      const before = (await restored.pool.query(points)).rows;
      await restored.pool.query('UPDATE listing SET geom_publica = NULL');
      expect((await restored.pool.query(points)).rows).toEqual(before);
      // E um imóvel novo, em local novo, segue funcionando (sequência das âncoras).
      await restored.db.insert(schema.listing).values({
        orgId: a.orgId,
        responsavelId: a.userId,
        codigo: 'DEPOIS',
        geom: { lon: -46.6, lat: -23.5 },
      });

      const visible = await withPublicHost(app.db, `${a.slug}.imobiliary.com.br`, (tx) =>
        tx.select({ codigo: schema.listingPublic.codigo }).from(schema.listingPublic),
      );
      expect(visible!.map((row) => row.codigo).sort()).toEqual(['GEO0', 'GEO1', 'GEO2']);
      expect((await app.pool.query('SELECT id FROM listing')).rows).toEqual([]);
      await expect(app.pool.query('SELECT sal FROM app.sal_localizacao')).rejects.toMatchObject({
        code: '42501',
      });
      // A coordenada exata e a view saem só para a aplicação e a vitrine: nada para o `PUBLIC`.
      const { rows } = await restored.pool.query<{ objeto: string; quem: string }>(`
        SELECT DISTINCT o.objeto, coalesce(r.rolname, 'PUBLIC')::text AS quem
        FROM (
          SELECT 'desbloqueio' AS objeto, proowner AS dono,
            coalesce(proacl, acldefault('f', proowner)) AS acl
          FROM pg_proc WHERE oid = 'vitrine.localizacao_desbloqueada(text, text)'::regprocedure
          UNION ALL
          SELECT 'view', relowner, relacl FROM pg_class
          WHERE oid = 'vitrine.listing_public'::regclass
        ) o CROSS JOIN LATERAL aclexplode(o.acl) a LEFT JOIN pg_roles r ON r.oid = a.grantee
        WHERE a.grantee <> o.dono ORDER BY 1, 2`);
      expect(rows.map((row) => `${row.objeto} ${row.quem}`)).toEqual([
        'desbloqueio imobiliary_app',
        'desbloqueio imobiliary_public',
        'view imobiliary_app',
        'view imobiliary_public',
      ]);
    } finally {
      await app.close();
      await restored.close();
    }

    // O dono do banco não herda nada do papel da view.
    const { rows } = await owner.db.execute<{ herda: boolean }>(sql`
      SELECT bool_or(inherit_option) AS herda FROM pg_auth_members
      WHERE roleid = 'imobiliary_vitrine'::regrole AND member = current_user::regrole`);
    expect(rows).toEqual([{ herda: false }]);

    // Nunca por cima de um banco existente.
    await expect(restoreBackup({ store, serverUrl: owner.url, database: name })).rejects.toThrow(
      /already exists/,
    );
    expect(await databaseExists(name)).toBe(true);
  });

  it('recusa dump corrompido e restauração que não confere, sem deixar banco para trás', async () => {
    const name = restoredName();
    created.push(name);
    const copy = new MemoryBackupStore();
    for (const [key, body] of store.objects) copy.objects.set(key, body);
    const dumpKey = backupKey(manifest.id, 'dump.pgc');
    const original = copy.objects.get(dumpKey)!;
    copy.objects.set(dumpKey, original.slice(0, original.length - 10));
    const restore = () => restoreBackup({ store: copy, serverUrl: owner.url, database: name });
    await expect(restore()).rejects.toThrow(/não confere com o manifesto/);

    copy.objects.set(dumpKey, original);
    const tampered = structuredClone(manifest);
    tampered.tabelas['public.lead']!.linhas += 1;
    copy.objects.set(
      backupKey(manifest.id, 'manifest.json'),
      new TextEncoder().encode(JSON.stringify(tampered)),
    );
    await expect(restore()).rejects.toThrow(/dados de public\.lead/);
    expect(await databaseExists(name)).toBe(false);
  });

  it('avisa quando falha, sem senha na mensagem, e não grava nada', async () => {
    const before = await store.keys('db/');
    const missing = urlOf('imobiliary_banco_que_nao_existe');
    await expect(backup(() => missing)).rejects.toThrow(/O backup do banco falhou/);
    await expect(
      backup(() => {
        throw new Error('sem postgres://dono:segredo@servidor/banco');
      }),
    ).rejects.toThrow(/sem <conexão>/);
    expect(alerts.map((alert) => alert.tipo)).toEqual(['falha', 'falha']);
    expect(JSON.stringify(alerts)).not.toContain(decodeURIComponent(new URL(missing).password));
    expect(JSON.stringify(alerts)).not.toContain('segredo');
    expect(await store.keys('db/')).toEqual(before);
  });
});

describe('retenção de 30 dias', () => {
  const now = new Date('2026-12-02T05:00:00Z');
  const old = (days: number) => backupId(new Date(now.getTime() - days * DAY));
  const fill = async (target: MemoryBackupStore, days: number[], complete = true) => {
    for (const age of days) {
      await target.put(backupKey(old(age), 'dump.pgc'), new Uint8Array());
      if (complete) await target.put(backupKey(old(age), 'manifest.json'), new Uint8Array());
    }
  };

  it('apaga o que passou de 30 dias, completo ou não, e nada mais', async () => {
    const target = new MemoryBackupStore();
    await fill(target, [45, 31, 29, 1]);
    await fill(target, [40], false);
    await target.put('outra/coisa', new Uint8Array());
    expect(await applyRetention(target, now)).toEqual([old(45), old(40), old(31)]);
    expect((await target.keys('')).length).toBe(5);
  });

  it('nunca apaga o último backup completo, por mais velho que seja', async () => {
    const target = new MemoryBackupStore();
    await fill(target, [90, 60]);
    await fill(target, [1], false);
    expect(await applyRetention(target, now)).toEqual([old(90)]);
    expect((await readManifestIds(target)).includes(old(60))).toBe(true);
  });

  const readManifestIds = async (target: MemoryBackupStore) =>
    (await target.keys('db/')).map((key) => key.split('/')[1]!);

  it('vale no R2 local, num bucket separado das fotos', async () => {
    const target = await openLocalBackupStore(temp);
    try {
      for (const age of [31, 2]) {
        await target.put(backupKey(old(age), 'dump.pgc'), new Uint8Array([age]));
        await target.put(backupKey(old(age), 'manifest.json'), new Uint8Array([age]));
      }
      expect(await applyRetention(target, now)).toEqual([old(31)]);
      expect(await target.keys('db/')).toEqual([
        backupKey(old(2), 'dump.pgc'),
        backupKey(old(2), 'manifest.json'),
      ]);
      expect(await target.get(backupKey(old(2), 'dump.pgc'))).toEqual(new Uint8Array([2]));
      expect(await target.get(backupKey(old(31), 'dump.pgc'))).toBeNull();
    } finally {
      await target.close();
    }
  });
});

describe('agendamento e aviso', () => {
  it('diário: espera a hora marcada, segue depois de uma falha e para quando mandam', async () => {
    expect(nextRun(new Date('2026-12-02T04:59:00Z'), 5).toISOString()).toBe(
      '2026-12-02T05:00:00.000Z',
    );
    expect(nextRun(new Date('2026-12-02T05:00:00Z'), 5).toISOString()).toBe(
      '2026-12-03T05:00:00.000Z',
    );
    let clock = new Date('2026-12-02T12:00:00Z').getTime();
    const stop = new AbortController();
    const runs: string[] = [];
    const scheduler = daily({
      now: () => new Date(clock),
      sleep: (ms) => {
        clock += ms;
        return Promise.resolve();
      },
    });
    await scheduler.run(() => {
      runs.push(new Date(clock).toISOString());
      if (runs.length === 2) stop.abort();
      return Promise.reject(new Error('falhou de propósito'));
    }, stop.signal);
    expect(runs).toEqual(['2026-12-03T05:00:00.000Z', '2026-12-04T05:00:00.000Z']);
    expect(() => daily({ hourUtc: 24 })).toThrow(/0 a 23/);
  });

  it('o aviso local vai para o arquivo, uma linha por aviso', async () => {
    const file = join(temp, 'avisos', 'alertas.jsonl');
    const alert = { tipo: 'falha' as const, quando: '2026-12-02T05:00:00Z', mensagem: 'x' };
    await logNotifier(file).notify(alert);
    await logNotifier(file).notify(alert);
    expect(readFileSync(file, 'utf8').trim().split('\n')).toHaveLength(2);
  });

  it('tira do dump o que o banco novo já tem ou só o provedor aplica', () => {
    const toc = [
      '; comentário',
      '6; 2615 1 SCHEMA - app neondb_owner',
      '7; 2615 2 SCHEMA - public pg_database_owner',
      '8; 2615 3 SCHEMA - outro neondb_owner',
      '9; 0 0 DEFAULT ACL public DEFAULT PRIVILEGES FOR TABLES cloud_admin',
      '10; 0 0 DEFAULT ACL app DEFAULT PRIVILEGES FOR TABLES neondb_owner',
      '11; 0 0 ACL - SCHEMA app neondb_owner',
    ].join('\n');
    expect(restorableEntries(toc, ['app'], 'neondb_owner').split('\n')).toEqual([
      '; comentário',
      '8; 2615 3 SCHEMA - outro neondb_owner',
      '10; 0 0 DEFAULT ACL app DEFAULT PRIVILEGES FOR TABLES neondb_owner',
      '11; 0 0 ACL - SCHEMA app neondb_owner',
    ]);
  });

  it('deixa privilégios e comentários de outro papel para a passada feita como ele', () => {
    const database = [
      '; comentário',
      '1; 1259 1 VIEW vitrine listing_public imobiliary_vitrine',
      '2; 0 0 ACL - SCHEMA vitrine neondb_owner',
      '3; 0 0 ACL public TABLE listing neondb_owner',
    ];
    const asRole = [
      '4; 0 0 ACL vitrine TABLE listing_public imobiliary_vitrine',
      '5; 0 0 COMMENT vitrine VIEW listing_public imobiliary_vitrine\r',
    ];
    expect(
      entriesByRole([...database, ...asRole].join('\n'), [
        'imobiliary_vitrine',
        'imobiliary_outro',
      ]),
    ).toEqual({
      database: database.join('\n'),
      roles: [{ role: 'imobiliary_vitrine', entries: asRole.join('\n') }],
    });
  });
});
