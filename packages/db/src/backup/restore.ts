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
import { safeMessage, sha256, type BackupManifest } from './backup';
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

/**
 * Separa os privilégios e comentários de objetos de outros papéis, que só o dono do objeto
 * aplica: eles são aplicados com `SET ROLE`, e o resto com o dono do banco. Assim ninguém precisa
 * herdar o papel: a associação é do servidor inteiro, e ligá-la e desligá-la atrapalha quem
 * estiver restaurando ao mesmo tempo. Sem a herança no meio, o `GRANT` do dono do banco nesses
 * objetos só avisa: a view perde os privilégios e a função fica com o `EXECUTE` do `PUBLIC`.
 */
export function entriesByRole(toc: string, roles: string[]) {
  const roleOf = (line: string) =>
    /^\d+; \d+ \d+ (ACL|COMMENT|SECURITY LABEL) /.test(line)
      ? roles.find((role) => line.trimEnd().endsWith(` ${role}`))
      : undefined;
  const lines = toc.split('\n');
  const only = (role?: string) => lines.filter((line) => roleOf(line) === role).join('\n');
  return {
    database: only(),
    roles: roles.map((role) => ({ role, entries: only(role) })).filter((pass) => pass.entries),
  };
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
    await toolVersion('psql', workDir);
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

    // Para entregar a view e o desbloqueio ao papel deles sem superusuário: o dono do banco só
    // precisa poder `SET ROLE` (dado pela migração 0003) e o papel, criar no esquema do banco novo
    // durante a restauração. Nada aqui altera papéis, que são compartilhados pelo servidor.
    const onSchema = (verb: 'GRANT' | 'REVOKE', preposition: 'TO' | 'FROM') =>
      manifest.donos.map(
        ({ esquema, papel }) =>
          `--command=${verb} CREATE ON SCHEMA ${escapeIdentifier(esquema)} ${preposition} ${escapeIdentifier(papel)}`,
      );
    const toc = await runPgTool({ tool: 'pg_restore', args: ['--list', file], workDir });
    const passes = entriesByRole(restorableEntries(toc, manifest.esquemas, manifest.dono), roles);
    // O `pg_restore` só escreve o SQL; quem aplica é o `psql`, porque o `SET ROLE` precisa
    // entrar no meio da mesma transação.
    const script = async (label: string, entries: string) => {
      const list = join(workDir, `${label}.txt`);
      const out = join(workDir, `${label}.sql`);
      writeFileSync(list, entries);
      const args = [`--use-list=${list}`, `--file=${out}`, file];
      await runPgTool({ tool: 'pg_restore', args, workDir });
      return `--file=${out}`;
    };
    const steps = [
      ...onSchema('GRANT', 'TO'),
      await script('banco', passes.database),
      ...onSchema('REVOKE', 'FROM'),
    ];
    for (const { role, entries } of passes.roles) {
      const asRole = `--command=SET ROLE ${escapeIdentifier(role)}`;
      steps.push(asRole, await script(role, entries), '--command=RESET ROLE');
    }
    // Tudo ou nada: nenhum estado intermediário (função ainda aberta ao `PUBLIC`) é confirmado.
    await runPgTool({
      tool: 'psql',
      args: [
        '--no-psqlrc',
        '--quiet',
        '--single-transaction',
        '--set=ON_ERROR_STOP=1',
        // Sem DETAIL nem CONTEXT: o erro de uma carga mostraria a linha, com dado pessoal.
        '--set=VERBOSITY=terse',
        '--set=SHOW_CONTEXT=never',
        `--dbname=${name}`,
        ...steps,
      ],
      workDir,
      connectionString: url,
    });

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
    // A carga não coleta estatísticas.
    await withClient(url, (client) => client.query('ANALYZE'));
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
    ).catch((failure: unknown) => {
      throw new Error(
        `${safeMessage(error, url)}\nO banco ${name} não pôde ser apagado ` +
          `(${safeMessage(failure, url)}): apague-o e não o use.`,
        { cause: error },
      );
    });
    throw error;
  } finally {
    rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
