/// <reference types="node" />
// `pnpm db:backup` (E02-07, RNF-11): `pg_dump` comprimido do banco inteiro (inclusive o esquema
// `app`, que tem o segredo e as âncoras da localização) para o armazenamento, com um manifesto
// para conferir a restauração, e retenção de 30 dias. Qualquer falha vira aviso.
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from 'pg';
import { directConnectionString } from '../env';
import { inspectDatabase, type DatabaseState } from './inspect';
import {
  BACKUP_PREFIX,
  backupId,
  backupKey,
  DUMP_FILE,
  expiredBackups,
  MANIFEST_FILE,
  type BackupNotifier,
} from './layout';
import { runPgTool, toolVersion } from './pg-tools';
import type { BackupStore } from './store';

export interface BackupManifest extends DatabaseState {
  formato: 1;
  id: string;
  criadoEm: string;
  banco: string;
  /** Dono do banco: a restauração precisa do mesmo papel. */
  dono: string;
  servidor: string;
  pgDump: string;
  dump: { bytes: number; sha256: string };
}

export const sha256 = (body: Uint8Array) => createHash('sha256').update(body).digest('hex');

/** Mensagem que pode ir para log e aviso: sem a senha nem a string de conexão. */
export function safeMessage(error: unknown, connectionString?: string) {
  let message = error instanceof Error ? error.message : String(error);
  message = message.replace(/postgres(ql)?:\/\/\S+/gi, '<conexão>');
  const password = connectionString && URL.parse(connectionString)?.password;
  for (const secret of password ? [password, decodeURIComponent(password)] : []) {
    message = message.replaceAll(secret, '<senha>');
  }
  return message.slice(0, 1000);
}

async function dumpDatabase(connectionString: string, now: Date, workDir: string) {
  const file = join(workDir, DUMP_FILE);
  const pgDump = await toolVersion('pg_dump', workDir);
  const client = new Client({ connectionString: directConnectionString(connectionString) });
  client.on('error', () => undefined);
  await client.connect();
  try {
    // O `pg_dump` usa o mesmo instantâneo desta transação: o manifesto descreve exatamente o dump.
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query(
      'SET LOCAL idle_in_transaction_session_timeout = 0; SET LOCAL statement_timeout = 0',
    );
    const { rows } = await client.query<
      Record<'instantaneo' | 'banco' | 'dono' | 'servidor', string>
    >(
      `SELECT pg_export_snapshot() AS instantaneo, current_database() AS banco,
         current_user AS dono, current_setting('server_version') AS servidor`,
    );
    const { instantaneo, ...source } = rows[0]!;
    await runPgTool({
      tool: 'pg_dump',
      args: ['--format=custom', '--compress=6', `--snapshot=${instantaneo}`, `--file=${file}`],
      workDir,
      connectionString,
    });
    const state = await inspectDatabase(client);
    await client.query('COMMIT');

    const toc = await runPgTool({ tool: 'pg_restore', args: ['--list', file], workDir });
    if (!/ TABLE DATA app sal_localizacao /.test(toc)) {
      throw new Error('O dump não traz o segredo da localização (app.sal_localizacao).');
    }
    const body = readFileSync(file);
    const manifest: BackupManifest = {
      formato: 1,
      id: backupId(now),
      criadoEm: now.toISOString(),
      ...source,
      pgDump,
      dump: { bytes: body.byteLength, sha256: sha256(body) },
      ...state,
    };
    return { manifest, body };
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** Apaga o que passou de 30 dias, o manifesto primeiro. Devolve os ids apagados. */
export async function applyRetention(store: BackupStore, now: Date) {
  const expired = expiredBackups(await store.keys(BACKUP_PREFIX), now);
  for (const { keys } of expired) {
    const manifests = keys.filter((key) => key.endsWith(`/${MANIFEST_FILE}`));
    if (manifests.length) await store.delete(manifests);
    await store.delete(keys.filter((key) => !manifests.includes(key)));
  }
  return expired.map((backup) => backup.id);
}

export interface BackupOptions {
  /** Conexão do dono do banco. Funções: o que falhar ao abrir também vira aviso. */
  databaseUrl: () => string;
  openStore: () => Promise<BackupStore>;
  notifier: BackupNotifier;
  now?: () => Date;
}

export interface BackupSummary {
  id: string;
  bytes: number;
  tabelas: number;
  linhas: number;
  apagados: string[];
}

export async function runBackup({
  databaseUrl,
  openStore,
  notifier,
  now = () => new Date(),
}: BackupOptions): Promise<BackupSummary> {
  let url: string | undefined;
  try {
    url = databaseUrl();
    const workDir = mkdtempSync(join(tmpdir(), 'imobiliary-backup-'));
    try {
      const { manifest, body } = await dumpDatabase(url, now(), workDir);
      const store = await openStore();
      try {
        await store.put(backupKey(manifest.id, DUMP_FILE), body);
        await store.put(
          backupKey(manifest.id, MANIFEST_FILE),
          new TextEncoder().encode(JSON.stringify(manifest, null, 2)),
        );
        const digests = Object.values(manifest.tabelas);
        return {
          id: manifest.id,
          bytes: manifest.dump.bytes,
          tabelas: digests.length,
          linhas: digests.reduce((total, digest) => total + digest.linhas, 0),
          apagados: await applyRetention(store, now()),
        };
      } finally {
        await store.close();
      }
    } finally {
      // O dump em disco tem dados pessoais.
      rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  } catch (error) {
    const mensagem = `O backup do banco falhou: ${safeMessage(error, url)}`;
    await notifier
      .notify({ tipo: 'falha', quando: now().toISOString(), mensagem })
      .catch((failure: unknown) =>
        console.error(`O aviso também falhou: ${safeMessage(failure, url)}`),
      );
    throw new Error(mensagem, { cause: error });
  }
}
