// Regras de nome dos arquivos, usadas pelo Worker e pelo comando de publicação.
// Sem imports: o script .mjs carrega este .ts direto no Node.

export const COVERAGE_KEY = 'coverage.json';

/** Nome sem a extensão: sem barra, sem espaço e sem começar por ponto. */
export const ARCHIVE_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

// Último trecho do nome: `.2026-12`, `.2026-12-02`, `.2026-12-b` ou `.v0`.
const VERSION = /\.(?:\d{4}-\d{2}|v\d+)(?:-[a-z0-9]+)*$/;

/** Só um arquivo com versão no nome pode ser cacheado como imutável (PRD §9.2). */
export const isVersioned = (archive: string) => VERSION.test(archive);

export function isPublishableKey(key: string): boolean {
  if (key === COVERAGE_KEY) return true;
  return key.endsWith('.pmtiles') && ARCHIVE_NAME.test(key.slice(0, -'.pmtiles'.length));
}
