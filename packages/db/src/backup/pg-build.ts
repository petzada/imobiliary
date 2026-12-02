/// <reference types="node" />
// Qual build do PostgreSQL da EDB se usa e onde fica no cache compartilhado: do cliente de backup
// (`pg-tools.ts`) e do servidor de teste (`testing/local.ts`).
import { join, resolve } from 'node:path';
import { mainRepositoryRoot, workspaceRoot } from '../env';

export const PG_BUILD = '17.12-2';
export const PG_ARCHIVE = `postgresql-${PG_BUILD}-windows-x64-binaries.zip`;
export const PG_ARCHIVE_URL = `https://get.enterprisedb.com/postgresql/${PG_ARCHIVE}`;
/** Publicado em `<url>.sha256`. */
export const PG_ARCHIVE_SHA256 = '520c8c6f19abb3b31fa83ec5e486e2f769eedd7593d94e60a7cda8a5bfb4df91';

/** `$PIPELINE_CACHE` → `<checkout principal>/pipeline/.cache`. */
export function cacheDir(env: Record<string, string | undefined> = process.env) {
  if (env.PIPELINE_CACHE) return resolve(env.INIT_CWD ?? process.cwd(), env.PIPELINE_CACHE);
  return join(mainRepositoryRoot(workspaceRoot) ?? workspaceRoot, 'pipeline', '.cache');
}

export const pgArchivePath = (cache: string) =>
  join(cache, 'downloads', `postgresql-${PG_BUILD}`, PG_ARCHIVE);
