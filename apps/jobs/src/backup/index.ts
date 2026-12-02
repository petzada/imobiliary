// E02-07: o `pg_dump` não roda num Worker; o backup é um script de `@imobiliary/db`
// (docs/runbook.md). Aqui fica só a vigia, independente da máquina que faz o backup: olha o bucket
// e avisa se não há um recente. Ligar a um cron e ao bucket de backups é do primeiro deploy.
import { BACKUP_PREFIX, staleBackupAlert, type BackupNotifier } from '@imobiliary/db/backup/layout';

/** O recorte de `R2Bucket` que a vigia usa. */
export interface BackupBucket {
  list(options: { prefix: string; cursor?: string }): Promise<{
    objects: { key: string }[];
    truncated: boolean;
    cursor?: string;
  }>;
}

export async function watchBackups(
  bucket: BackupBucket,
  notifier: BackupNotifier,
  now = new Date(),
) {
  const keys: string[] = [];
  try {
    let cursor: string | undefined;
    do {
      const page = await bucket.list({ prefix: BACKUP_PREFIX, cursor });
      keys.push(...page.objects.map((object) => object.key));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  } catch (error) {
    // Sem conseguir olhar, também se avisa; o erro segue para a fila reentregar.
    await notifier.notify({
      tipo: 'falha',
      quando: now.toISOString(),
      mensagem: 'A vigia não conseguiu listar os backups.',
    });
    throw error;
  }
  const alert = staleBackupAlert(keys, now);
  if (alert) await notifier.notify(alert);
  return alert;
}
