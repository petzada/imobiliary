// Vigia dos backups: avisa quando falta um recente ou quando não dá para olhar.
import { backupId, backupKey, type BackupAlert } from '@imobiliary/db/backup/layout';
import { describe, expect, it } from 'vitest';
import { watchBackups, type BackupBucket } from '../src/backup';

const NOW = new Date('2026-12-02T12:00:00Z');
const hoursAgo = (hours: number) => backupId(new Date(NOW.getTime() - hours * 3_600_000));

/** Uma chave por página, para provar a paginação. */
const bucket = (keys: string[]): BackupBucket => ({
  list: ({ cursor }) => {
    const at = Number(cursor ?? 0);
    return Promise.resolve({
      objects: keys.slice(at, at + 1).map((key) => ({ key })),
      truncated: at + 1 < keys.length,
      cursor: String(at + 1),
    });
  },
});

function collector() {
  const alerts: BackupAlert[] = [];
  return {
    alerts,
    notify: (alert: BackupAlert) => {
      alerts.push(alert);
      return Promise.resolve();
    },
  };
}

const complete = (id: string) => [backupKey(id, 'dump.pgc'), backupKey(id, 'manifest.json')];

describe('vigia dos backups', () => {
  it('não avisa com um backup completo nas últimas 26 h', async () => {
    const notifier = collector();
    const keys = [...complete(hoursAgo(50)), ...complete(hoursAgo(25))];
    expect(await watchBackups(bucket(keys), notifier, NOW)).toBeNull();
    expect(notifier.alerts).toEqual([]);
  });

  it('avisa quando o último completo é antigo, mesmo com um incompleto novo', async () => {
    const notifier = collector();
    const keys = [...complete(hoursAgo(27)), backupKey(hoursAgo(1), 'dump.pgc')];
    await watchBackups(bucket(keys), notifier, NOW);
    expect(notifier.alerts).toMatchObject([{ tipo: 'atrasado' }]);
  });

  it('avisa quando não há backup nenhum', async () => {
    const notifier = collector();
    await watchBackups(bucket([]), notifier, NOW);
    expect(notifier.alerts).toMatchObject([{ mensagem: 'Não há nenhum backup do banco.' }]);
  });

  it('avisa e repassa o erro quando não consegue listar', async () => {
    const notifier = collector();
    const broken: BackupBucket = { list: () => Promise.reject(new Error('R2 fora')) };
    await expect(watchBackups(broken, notifier, NOW)).rejects.toThrow('R2 fora');
    expect(notifier.alerts).toMatchObject([{ tipo: 'falha' }]);
  });
});
