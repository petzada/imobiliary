/// <reference types="node" />
// `pnpm db:restore` (E02-07): restaura um backup num banco NOVO do servidor indicado (uma branch
// Neon nova ou outro projeto) e confere dados e catálogo com o manifesto. Nunca grava por cima de
// um banco existente.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, escapeIdentifier } from 'pg';
import { directConnectionString } from '../env';
import { readMigrations } from '../migrator';
import { sha256, type BackupManifest } from './backup';
import { inspectDatabase, stateDifferences } from './inspect';
import { BACKUP_PREFIX, backupKey, DUMP_FILE, groupBackups, MANIFEST_FILE } from './layout';
import { runPgTool, toolVersion } from './pg-tools';
import type { BackupStore } from './store';

/** O primeiro comando destas migrações cria os papéis, de forma idempotente e conferida. */
const ROLE_MIGRATIONS = ['0002_rls', '0003_localizacao'];

async function withClient<T>(connectionString: string, run: (client: Client) => Promise<T>) {
  const client = new Client({ connectionString });
  client.on('error', () => undefined);
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

export async function readManifest(store: BackupStore, id = 'latest'): Promise<BackupManifest> {
  const complete = groupBackups(await store.keys(BACKUP_PREFIX)).filter((b) => b.complete);
  const found = id === 'latest' ? complete.at(-1) : complete.find((backup) => backup.id === id);
  if (!found) {
    throw new Error(id === 'latest' ? 'Não há backup completo.' : `Backup ${id} não encontrado.`);
  }
  const body = await store.get(backupKey(found.id, MANIFEST_FILE));
  const manifest = JSON.parse(new TextDecoder().decode(body!)) as BackupManifest;
  if (manifest.formato !== 1) throw new Error('Formato de manifesto desconhecido.');
  return manifest;
}

/**
 * Entradas do dump que o banco novo já tem (os esquemas, criados antes para a troca de dono) ou
 * que só o provedor pode aplicar (privilégios padrão de outros papéis, no Neon).
 */
export function restorableEntries(toc: string, schemas: string[], owner: string) {
  const existing = new Set(['public', ...schemas]);
  return toc
    .split('\n')
    .filter((line) => {
      const schema = /^\d+; \d+ \d+ SCHEMA - (\S+) /.exec(line)?.[1];
      if (schema) return !existing.has(schema);
      return !/^\d+; \d+ \d+ DEFAULT ACL /.test(line) || line.trimEnd().endsWith(` ${owner}`);
    })
    .join('\n');
}

export interface RestoreOptions {
  store: BackupStore;
  /** Dono do banco no servidor de destino (qualquer banco dele): o novo é criado ao lado. */
  serverUrl: string;
  /** `latest` ou o id do backup. */
  backup?: string;
  database?: string;
}

export interface RestoreSummary {
  id: string;
  database: string;
  tabelas: number;
  linhas: number;
  segundos: number;
}

export async function restoreBackup({
  store,
  serverUrl,
  backup = 'latest',
  database,
}: RestoreOptions): Promise<RestoreSummary> {
  const started = Date.now();
  const manifest = await readManifest(store, backup);
  const name = database ?? `imobiliary_restore_${manifest.id.toLowerCase()}`;
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(name)) {
    throw new Error('Nome de banco inválido: use letras minúsculas, números e _.');
  }
  const dump = await store.get(backupKey(manifest.id, DUMP_FILE));
  if (!dump || sha256(dump) !== manifest.dump.sha256) {
    throw new Error(`O dump do backup ${manifest.id} falta ou não confere com o manifesto.`);
  }
  const roles = [...new Set(manifest.donos.map((item) => item.papel))];
  const unknown = roles.find((role) => !role.startsWith('imobiliary_'));
  if (unknown) throw new Error(`Há objetos de um papel desconhecido no backup: ${unknown}.`);

  const server = directConnectionString(serverUrl);
  const target = new URL(server);
  target.pathname = `/${name}`;
  const url = target.toString();

  await withClient(server, async (client) => {
    const { rows } = await client.query<{ dono: string }>('SELECT current_user AS dono');
    if (rows[0]!.dono !== manifest.dono) {
      throw new Error(`Conecte como ${manifest.dono}, o dono do banco que gerou o backup.`);
    }
    // Falha se o banco já existir: nada é sobrescrito.
    await client.query(`CREATE DATABASE ${escapeIdentifier(name)}`);
  });

  const workDir = mkdtempSync(join(tmpdir(), 'imobiliary-restore-'));
  try {
    const file = join(workDir, DUMP_FILE);
    writeFileSync(file, dump);
    await toolVersion('pg_restore', workDir);
    await withClient(url, async (client) => {
      for (const migration of readMigrations()) {
        if (ROLE_MIGRATIONS.includes(migration.tag)) {
          await client.query(migration.up.split('--> statement-breakpoint')[0]!);
        }
      }
      for (const schema of manifest.esquemas) {
        await client.query(`CREATE SCHEMA ${escapeIdentifier(schema)}`);
      }
    });

    // Para entregar a view e o desbloqueio ao papel deles sem superusuário: o dono do banco age
    // como o papel e o papel pode criar no esquema, só durante a restauração.
    const owner = escapeIdentifier(manifest.dono);
    const onSchema = (verb: 'GRANT' | 'REVOKE', preposition: 'TO' | 'FROM') =>
      manifest.donos.map(
        ({ esquema, papel }) =>
          `${verb} CREATE ON SCHEMA ${escapeIdentifier(esquema)} ${preposition} ${escapeIdentifier(papel)}`,
      );
    const inherit = (value: boolean) =>
      roles.map(
        (role) => `GRANT ${escapeIdentifier(role)} TO ${owner} WITH INHERIT ${String(value)}`,
      );
    const apply = (statements: string[]) =>
      withClient(url, async (client) => {
        for (const statement of statements) await client.query(statement);
      });

    const toc = await runPgTool({ tool: 'pg_restore', args: ['--list', file], workDir });
    const list = join(workDir, 'entradas.txt');
    writeFileSync(list, restorableEntries(toc, manifest.esquemas, manifest.dono));
    try {
      await apply([...inherit(true), ...onSchema('GRANT', 'TO')]);
      await runPgTool({
        tool: 'pg_restore',
        args: [
          '--exit-on-error',
          '--single-transaction',
          `--use-list=${list}`,
          `--dbname=${name}`,
          file,
        ],
        workDir,
        connectionString: url,
      });
    } finally {
      await apply([...onSchema('REVOKE', 'FROM'), ...inherit(false)]);
    }

    const restored = await withClient(url, async (client) => {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const state = await inspectDatabase(client);
      await client.query('COMMIT');
      return state;
    });
    const differences = stateDifferences(manifest, restored);
    if (differences.length > 0) {
      throw new Error(
        `A restauração não confere com o backup (${differences.length} diferença(s)):\n` +
          differences.slice(0, 20).join('\n'),
      );
    }
    // O `pg_restore` não coleta estatísticas.
    await apply(['ANALYZE']);
    const digests = Object.values(restored.tabelas);
    return {
      id: manifest.id,
      database: name,
      tabelas: digests.length,
      linhas: digests.reduce((total, digest) => total + digest.linhas, 0),
      segundos: Math.round((Date.now() - started) / 100) / 10,
    };
  } catch (error) {
    // Banco pela metade não fica para trás; ele foi criado agora, por esta execução.
    await withClient(server, (client) =>
      client.query(`DROP DATABASE IF EXISTS ${escapeIdentifier(name)} WITH (FORCE)`),
    ).catch(() => undefined);
    throw error;
  } finally {
    rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
