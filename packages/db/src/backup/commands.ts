/// <reference types="node" />
// Linha de comando de `pnpm db:backup`, `pnpm db:restore` e `pnpm db:pg-tools` (docs/runbook.md).
import { join } from 'node:path';
import { resolveDatabaseUrl } from '../env';
import { localR2Dir } from '../seed/local-r2';
import { runBackup } from './backup';
import { BACKUP_PREFIX, groupBackups, staleBackupAlert } from './layout';
import { openLocalBackupStore } from './local-store';
import { cacheDir, downloadPgTools } from './pg-tools';
import { restoreBackup } from './restore';
import { daily, DEFAULT_HOUR_UTC, logNotifier, once } from './schedule';

export interface BackupFlags {
  daily?: boolean;
  hour?: string;
  list?: boolean;
  check?: boolean;
  backup?: string;
  database?: string;
  'persist-to'?: string;
}

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const notifier = () => logNotifier(join(cacheDir(), 'backups', 'alertas.jsonl'));

async function backup(flags: BackupFlags) {
  const persist = localR2Dir({ persistTo: flags['persist-to'] });
  if (flags.list || flags.check) {
    const store = await openLocalBackupStore(persist);
    try {
      const keys = await store.keys(BACKUP_PREFIX);
      if (flags.list) {
        for (const item of groupBackups(keys)) {
          console.log(`${item.id}  ${item.complete ? 'completo' : 'INCOMPLETO'}`);
        }
        return;
      }
      const alert = staleBackupAlert(keys, new Date());
      if (!alert) return console.log('Há um backup recente.');
      await notifier().notify(alert);
      process.exitCode = 1;
    } finally {
      await store.close();
    }
    return;
  }
  const job = async () => {
    const started = Date.now();
    const done = await runBackup({
      databaseUrl: () => resolveDatabaseUrl(),
      openStore: () => openLocalBackupStore(persist),
      notifier: notifier(),
    });
    console.log(
      `Backup ${done.id}: ${megabytes(done.bytes)}, ${done.tabelas} tabelas, ${done.linhas} linhas, ` +
        `em ${((Date.now() - started) / 1000).toFixed(1)} s.`,
    );
    console.log(
      `Retenção: ${done.apagados.length} backup(s) antigo(s) apagado(s). R2 local: ${persist}`,
    );
  };
  if (!flags.daily) return once.run(job);
  const scheduler = daily({ hourUtc: Number(flags.hour ?? DEFAULT_HOUR_UTC) });
  console.log(`Backup diário às ${flags.hour ?? DEFAULT_HOUR_UTC}h (UTC). Ctrl+C encerra.`);
  return scheduler.run(job);
}

async function restore(flags: BackupFlags) {
  // De propósito sem padrão: a `DATABASE_URL` costuma ser a produção.
  const serverUrl = process.env.RESTORE_DATABASE_URL;
  if (!serverUrl) {
    throw new Error(
      'Defina RESTORE_DATABASE_URL com a conexão do dono do banco no destino (branch Neon nova).',
    );
  }
  const store = await openLocalBackupStore(localR2Dir({ persistTo: flags['persist-to'] }));
  try {
    const done = await restoreBackup({
      store,
      serverUrl,
      backup: flags.backup,
      database: flags.database,
    });
    console.log(
      `Backup ${done.id} restaurado no banco ${done.database}: ${done.tabelas} tabelas e ` +
        `${done.linhas} linhas conferidas, catálogo igual, em ${done.segundos} s.`,
    );
  } finally {
    await store.close();
  }
}

export async function backupCommand(
  command: 'backup' | 'restore' | 'pg-tools',
  flags: BackupFlags,
) {
  if (command === 'pg-tools') {
    console.log(`Cliente do PostgreSQL em ${await downloadPgTools()}`);
    return;
  }
  await (command === 'backup' ? backup(flags) : restore(flags));
}
