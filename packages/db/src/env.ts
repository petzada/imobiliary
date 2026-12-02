/// <reference types="node" />
// Onde achar a `DATABASE_URL` na execução local (docs/adr/0002-execucao-local.md).
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

export const workspaceRoot = resolve(import.meta.dirname, '../../..');

/** Numa worktree do git, `.git` é um arquivo que aponta para o repositório principal. */
export function mainRepositoryRoot(root: string): string | undefined {
  const dotGit = join(root, '.git');
  if (!existsSync(dotGit) || !statSync(dotGit).isFile()) return undefined;
  const gitDir = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, 'utf8'))?.[1]?.trim();
  const match = gitDir && /^(.*)[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/.exec(resolve(root, gitDir));
  return match ? match[1] : undefined;
}

export interface ResolveOptions {
  env?: Record<string, string | undefined>;
  root?: string;
}

const devVarsFiles = (root: string) =>
  [root, mainRepositoryRoot(root)]
    .filter((dir) => dir !== undefined)
    .map((dir) => join(dir, '.dev.vars'));

const whereDevVars = ({ root = workspaceRoot }: ResolveOptions) =>
  devVarsFiles(root)
    .map((file) => dirname(file))
    .join(' ou ');

/** Ambiente, depois `.dev.vars` da raiz e, numa worktree, o do repositório principal. */
export function readLocalVar(
  name: string,
  { env = process.env, root = workspaceRoot }: ResolveOptions = {},
): string | undefined {
  if (env[name]) return env[name];
  for (const file of devVarsFiles(root)) {
    if (!existsSync(file)) continue;
    const value = parseEnv(readFileSync(file, 'utf8'))[name];
    if (value) return value;
  }
  return undefined;
}

/** O banco de desenvolvimento. Para testes, `resolveTestDatabase` (`testing/url.ts`). */
export function resolveDatabaseUrl(options: ResolveOptions = {}): string {
  const url = readLocalVar('DATABASE_URL', options);
  if (url) return url;
  const where = whereDevVars(options);
  throw new Error(
    'DATABASE_URL não encontrada. Os testes de integração e as migrações precisam de um ' +
      'PostgreSQL com PostGIS. Defina a variável de ambiente DATABASE_URL ou a linha ' +
      `DATABASE_URL=... em um destes arquivos: ${where} (.dev.vars).`,
  );
}

/** Login do papel de jobs (`pnpm db:logins`), para as cargas do pipeline. */
export function resolveJobsUrl(options: ResolveOptions = {}): string {
  const url = readLocalVar('DATABASE_JOBS_URL', options);
  if (url) return url;
  const where = whereDevVars(options);
  throw new Error(`DATABASE_JOBS_URL não encontrada em ${where} (.dev.vars): rode pnpm db:logins.`);
}

/**
 * Migrações e `CREATE DATABASE` usam a conexão direta do Neon (sem o pooler). Também fixa
 * `sslmode=verify-full`, que é o que o `pg` já faz com `require`, sem o aviso.
 */
export function directConnectionString(connectionString: string): string {
  const url = new URL(connectionString);
  if (url.hostname.endsWith('.neon.tech')) url.hostname = url.hostname.replace('-pooler.', '.');
  if (url.searchParams.get('sslmode') === 'require') url.searchParams.set('sslmode', 'verify-full');
  return url.toString();
}
