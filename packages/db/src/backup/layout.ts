// Onde ficam os backups, quanto tempo duram e como se avisa uma falha (E02-07, RNF-11).
// Sem APIs de Node: também é lido pela vigia em `apps/jobs`.

export const BACKUP_PREFIX = 'db/';
export const DUMP_FILE = 'dump.pgc';
/** Gravado por último: backup sem manifesto não terminou. */
export const MANIFEST_FILE = 'manifest.json';
export const RETENTION_DAYS = 30;
/** RPO de 24 h (RNF-11), com folga para a duração do próprio backup. */
export const MAX_AGE_HOURS = 26;

const HOUR = 3_600_000;
const ID = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z$/;

/** `20261202T050000000Z`: ordena como texto e vale como nome de arquivo. */
export const backupId = (date: Date) => date.toISOString().replace(/[-:.]/g, '');

export function backupDate(id: string): Date | null {
  const match = ID.exec(id);
  if (!match) return null;
  const [, y, mo, d, h, mi, s, ms] = match;
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}.${ms}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export const backupKey = (id: string, file: string) => `${BACKUP_PREFIX}${id}/${file}`;

export interface StoredBackup {
  id: string;
  date: Date;
  complete: boolean;
  keys: string[];
}

/** Agrupa as chaves por backup, do mais antigo ao mais novo. Chaves estranhas são ignoradas. */
export function groupBackups(keys: readonly string[]): StoredBackup[] {
  const found = new Map<string, StoredBackup>();
  for (const key of keys) {
    if (!key.startsWith(BACKUP_PREFIX)) continue;
    const [id = '', file] = key.slice(BACKUP_PREFIX.length).split('/');
    const date = backupDate(id);
    if (!date || !file) continue;
    const backup = found.get(id) ?? { id, date, complete: false, keys: [] };
    backup.keys.push(key);
    backup.complete ||= file === MANIFEST_FILE;
    found.set(id, backup);
  }
  return [...found.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** O que a retenção apaga: mais de 30 dias, nunca o último backup completo. */
export function expiredBackups(keys: readonly string[], now: Date, days = RETENTION_DAYS) {
  const backups = groupBackups(keys);
  const newest = backups.findLast((backup) => backup.complete)?.id;
  const limit = now.getTime() - days * 24 * HOUR;
  return backups.filter((backup) => backup.date.getTime() < limit && backup.id !== newest);
}

export interface BackupAlert {
  /** `falha`: o backup ou a retenção quebrou. `atrasado`: não há backup recente. */
  tipo: 'falha' | 'atrasado';
  quando: string;
  /** Sem senha, string de conexão nem dado pessoal. */
  mensagem: string;
}

/**
 * Quem leva o aviso à plataforma. Hoje, o log local; o canal real (e-mail ou WhatsApp, E11-04)
 * entra implementando a mesma interface.
 */
export interface BackupNotifier {
  notify(alert: BackupAlert): Promise<void>;
}

/** `null` quando há um backup completo dentro do prazo. */
export function staleBackupAlert(
  keys: readonly string[],
  now: Date,
  maxAgeHours = MAX_AGE_HOURS,
): BackupAlert | null {
  const last = groupBackups(keys).findLast((backup) => backup.complete);
  if (last && now.getTime() - last.date.getTime() <= maxAgeHours * HOUR) return null;
  const mensagem = last
    ? `O último backup do banco é de ${last.date.toISOString()}, há mais de ${maxAgeHours} h.`
    : 'Não há nenhum backup do banco.';
  return { tipo: 'atrasado', quando: now.toISOString(), mensagem };
}
