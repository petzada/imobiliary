/// <reference types="node" />
// Aplica as migrações geradas pelo drizzle-kit (`migrations/`) e os `down` escritos à mão
// (`migrations/down/`). Cada migração roda numa transação, sob um bloqueio consultivo.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Client } from 'pg';
import { directConnectionString } from './env';

const MIGRATIONS_DIR = resolve(import.meta.dirname, '../migrations');

export interface Migration {
  tag: string;
  up: string;
  down: string;
  hash: string;
}

export function readMigrations(dir = MIGRATIONS_DIR): Migration[] {
  const read = (...parts: string[]) =>
    readFileSync(join(dir, ...parts), 'utf8').replaceAll('\r\n', '\n');
  const journal = JSON.parse(read('meta', '_journal.json')) as { entries: { tag: string }[] };
  return journal.entries.map(({ tag }) => {
    const up = read(`${tag}.sql`);
    return {
      tag,
      up,
      down: read('down', `${tag}.sql`),
      hash: createHash('sha256').update(up).digest('hex'),
    };
  });
}

interface Applied {
  tag: string;
  hash: string;
}

/** Roda `step` numa transação com o bloqueio das migrações e o histórico já lido. */
async function locked<T>(client: Client, step: (applied: Applied[]) => Promise<T>): Promise<T> {
  await client.query('BEGIN');
  try {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('imobiliary:migracoes'))`);
    await client.query(`CREATE SCHEMA IF NOT EXISTS migracao`);
    await client.query(
      `CREATE TABLE IF NOT EXISTS migracao.aplicada (
         tag text PRIMARY KEY,
         hash text NOT NULL,
         aplicada_em timestamptz NOT NULL DEFAULT now()
       )`,
    );
    const { rows } = await client.query<Applied>(
      'SELECT tag, hash FROM migracao.aplicada ORDER BY tag',
    );
    const result = await step(rows);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

async function withClient<T>(connectionString: string, run: (client: Client) => Promise<T>) {
  const client = new Client({ connectionString: directConnectionString(connectionString) });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** Aplica as pendentes e devolve as tags aplicadas. */
export function migrateUp(
  connectionString: string,
  migrations = readMigrations(),
): Promise<string[]> {
  return withClient(connectionString, async (client) => {
    const done: string[] = [];
    for (;;) {
      const next = await locked(client, async (applied) => {
        const hashes = new Map(applied.map((a) => [a.tag, a.hash]));
        const changed = migrations.find((m) => (hashes.get(m.tag) ?? m.hash) !== m.hash);
        if (changed) {
          throw new Error(
            `A migração ${changed.tag} mudou depois de aplicada neste banco. ` +
              'Migração publicada não se edita: crie uma nova.',
          );
        }
        const pending = migrations.find((m) => !hashes.has(m.tag));
        if (!pending) return undefined;
        await client.query(pending.up);
        await client.query('INSERT INTO migracao.aplicada (tag, hash) VALUES ($1, $2)', [
          pending.tag,
          pending.hash,
        ]);
        return pending.tag;
      });
      if (!next) return done;
      done.push(next);
    }
  });
}

/** Desfaz as últimas `steps` migrações (ou todas) e devolve as tags desfeitas. */
export function rollback(
  connectionString: string,
  steps: number | 'all' = 1,
  migrations = readMigrations(),
): Promise<string[]> {
  return withClient(connectionString, async (client) => {
    const done: string[] = [];
    while (steps === 'all' || done.length < steps) {
      const undone = await locked(client, async (applied) => {
        const last = applied.at(-1);
        if (!last) return undefined;
        const migration = migrations.find((m) => m.tag === last.tag);
        if (!migration) {
          throw new Error(
            `A migração ${last.tag} está no banco, mas não nesta branch: não há como desfazê-la.`,
          );
        }
        await client.query(migration.down);
        await client.query('DELETE FROM migracao.aplicada WHERE tag = $1', [last.tag]);
        return last.tag;
      });
      if (!undone) break;
      done.push(undone);
    }
    return done;
  });
}
