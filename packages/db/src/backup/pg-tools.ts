/// <reference types="node" />
// Cliente do PostgreSQL 17 (`pg_dump`, `pg_restore`, `psql`). No Windows sem instalação, os binários
// portáteis oficiais (publicados pela EDB, indicados em postgresql.org/download/windows) ficam no
// cache compartilhado. A senha vai por variável de ambiente, nunca na linha de comando.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { rootCertificates } from 'node:tls';
import { promisify } from 'node:util';
import { directConnectionString, mainRepositoryRoot, workspaceRoot } from '../env';

export const PG_MAJOR = 17;
const PG_BUILD = '17.12-2';
const ARCHIVE = `postgresql-${PG_BUILD}-windows-x64-binaries.zip`;
export const PG_ARCHIVE_URL = `https://get.enterprisedb.com/postgresql/${ARCHIVE}`;
/** Publicado em `<url>.sha256`. */
const PG_ARCHIVE_SHA256 = '520c8c6f19abb3b31fa83ec5e486e2f769eedd7593d94e60a7cda8a5bfb4df91';

const run = promisify(execFile);

/** `$PIPELINE_CACHE` → `<checkout principal>/pipeline/.cache`. */
export function cacheDir(env: Record<string, string | undefined> = process.env) {
  if (env.PIPELINE_CACHE) return resolve(env.INIT_CWD ?? process.cwd(), env.PIPELINE_CACHE);
  return join(mainRepositoryRoot(workspaceRoot) ?? workspaceRoot, 'pipeline', '.cache');
}

const executable = (name: string) => (process.platform === 'win32' ? `${name}.exe` : name);
const portableBin = (cache: string) =>
  join(cache, 'tools', `postgresql-${PG_BUILD}`, 'pgsql', 'bin');

export type PgTool = 'pg_dump' | 'pg_restore' | 'psql';

/** `PG_BIN` → binários portáteis do cache → o que estiver no `PATH`. */
export function toolPath(tool: PgTool, env: Record<string, string | undefined> = process.env) {
  if (env.PG_BIN) return join(env.PG_BIN, executable(tool));
  const cached = join(portableBin(cacheDir(env)), executable(tool));
  return existsSync(cached) ? cached : executable(tool);
}

/** Variáveis do libpq para a conexão direta (sem pooler). */
export function connectionEnv(connectionString: string, certificates: string) {
  const url = new URL(directConnectionString(connectionString));
  const sslmode = url.searchParams.get('sslmode') ?? undefined;
  const env: Record<string, string> = {
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGAPPNAME: 'imobiliary-backup',
    PGCONNECT_TIMEOUT: '30',
  };
  if (sslmode) env.PGSSLMODE = sslmode;
  if (sslmode === 'verify-full' || sslmode === 'verify-ca') {
    // O libpq portátil não acha os certificados do sistema: vão os mesmos que o Node confia.
    writeFileSync(certificates, rootCertificates.join('\n'));
    env.PGSSLROOTCERT = certificates;
  }
  return env;
}

export interface PgRun {
  tool: PgTool;
  args: string[];
  /** Pasta temporária de quem chama, para o arquivo de certificados. */
  workDir: string;
  connectionString?: string;
}

export async function runPgTool({ tool, args, workDir, connectionString }: PgRun) {
  const inherited = Object.entries(process.env).filter(([key]) => !key.startsWith('PG'));
  const env = {
    ...Object.fromEntries(inherited),
    ...(connectionString && connectionEnv(connectionString, join(workDir, 'ca.pem'))),
  };
  try {
    const { stdout } = await run(toolPath(tool), args, { env, maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch (error) {
    const failure = error as { code?: unknown; stderr?: string };
    if (failure.code === 'ENOENT') {
      throw new Error(
        `${tool} não encontrado. No Windows, rode \`pnpm db:pg-tools\`; nos demais sistemas, ` +
          `instale o cliente do PostgreSQL ${PG_MAJOR} ou aponte PG_BIN.`,
        { cause: error },
      );
    }
    const detail = (failure.stderr ?? '').trim().split('\n').slice(-8).join('\n');
    throw new Error(`${tool} falhou: ${detail || 'sem mensagem'}`, { cause: error });
  }
}

export async function toolVersion(tool: PgTool, workDir: string) {
  const text = await runPgTool({ tool, args: ['--version'], workDir });
  const version = /(\d+)\.(\d+)/.exec(text);
  if (!version || Number(version[1]) < PG_MAJOR) {
    throw new Error(`${tool} precisa ser da versão ${PG_MAJOR} ou mais nova.`);
  }
  return version[0];
}

/** `pnpm db:pg-tools`: baixa, confere o SHA-256 e extrai só `pgsql/bin`. Devolve a pasta. */
export async function downloadPgTools(cache = cacheDir()) {
  if (process.platform !== 'win32') {
    throw new Error(`Instale o cliente do PostgreSQL ${PG_MAJOR} pelo sistema (ou aponte PG_BIN).`);
  }
  const bin = portableBin(cache);
  if (existsSync(join(bin, executable('pg_restore')))) return bin;
  const downloads = join(cache, 'downloads', `postgresql-${PG_BUILD}`);
  const target = join(cache, 'tools', `postgresql-${PG_BUILD}`);
  const staging = `${target}.parcial-${process.pid}`;
  mkdirSync(downloads, { recursive: true });
  mkdirSync(staging, { recursive: true });
  const archive = join(downloads, ARCHIVE);
  try {
    const response = await fetch(PG_ARCHIVE_URL);
    if (!response.ok || !response.body) {
      throw new Error(`Download falhou (${response.status}): ${PG_ARCHIVE_URL}`);
    }
    const hash = createHash('sha256');
    const measure = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        hash.update(chunk);
        done(null, chunk);
      },
    });
    const body = Readable.fromWeb(response.body);
    await pipeline(body, measure, createWriteStream(archive));
    if (hash.digest('hex') !== PG_ARCHIVE_SHA256) {
      rmSync(archive, { force: true });
      throw new Error('O arquivo baixado não confere com o SHA-256 publicado.');
    }
    // O `tar` do Windows (bsdtar) abre zip; o do Git Bash não.
    const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
    await run(tar, ['-xf', archive, '-C', staging, 'pgsql/bin']);
    rmSync(target, { recursive: true, force: true });
    renameSync(staging, target);
    return bin;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
