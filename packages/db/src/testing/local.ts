/// <reference types="node" />
// PostgreSQL 17 + PostGIS local para os testes (ADR 0004): binários oficiais portáteis, sem
// serviço no Windows, escutando só em 127.0.0.1. Binários e dados no cache compartilhado do
// pipeline; senhas geradas em `~/.imobiliary`. O `verify` importa este arquivo direto no Node.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  appendFileSync,
  cpSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import {
  cacheDir,
  PG_ARCHIVE_SHA256,
  PG_ARCHIVE_URL,
  PG_BUILD,
  pgArchivePath,
} from '../backup/pg-build';
import { workspaceRoot } from '../env';

/** Abaixo das portas efêmeras do Windows, para nenhuma conexão de saída ocupá-la por acaso. */
export const LOCAL_PORT = 45432;
export const POSTGIS_VERSION = '3.7.0';
const POSTGIS_BUNDLE = `postgis-bundle-pg17-${POSTGIS_VERSION}x64`;
export const POSTGIS_ARCHIVE_URL = `https://download.osgeo.org/postgis/windows/pg17/${POSTGIS_BUNDLE}.zip`;
/** Do arquivo cujo MD5 confere com o `.md5` publicado ao lado dele. */
const POSTGIS_SHA256 = '719f633cb69fc847edb8caed5bf2e90e6c2c5f41dad198272ab9e1f4aadaeb76';
/** Como o dono no Neon: ignora o RLS, cria bancos e papéis, mas não é superusuário. */
export const LOCAL_OWNER = 'dono_local';
/** O que o dono do Neon herda do `neon_superuser` (e o `postgres` local não daria sozinho). */
export const NEON_OWNER_ROLES = [
  'pg_read_all_data',
  'pg_write_all_data',
  'pg_monitor',
  'pg_signal_backend',
  'pg_maintain',
];
const SUPERUSER = 'postgres';
const DATABASE = 'imobiliary';
const READY = 'pronto';

type Env = Record<string, string | undefined>;

export function localPaths(env: Env = process.env, home = homedir()) {
  const cache = cacheDir(env);
  const install = join(cache, 'tools', `postgres-teste-${PG_BUILD}-postgis-${POSTGIS_VERSION}`);
  const base = join(cache, 'postgres-teste');
  const data = join(base, 'dados-pg17');
  const id = createHash('sha256').update(data.toLowerCase()).digest('hex').slice(0, 12);
  return {
    install,
    bin: join(install, 'pgsql', 'bin'),
    data,
    log: join(base, 'servidor.log'),
    secrets: join(home, '.imobiliary', `banco-local-${id}.json`),
    archives: [
      { file: pgArchivePath(cache), url: PG_ARCHIVE_URL, sha256: PG_ARCHIVE_SHA256 },
      {
        file: join(cache, 'downloads', 'postgis-pg17', `${POSTGIS_BUNDLE}.zip`),
        url: POSTGIS_ARCHIVE_URL,
        sha256: POSTGIS_SHA256,
      },
    ],
  };
}

type Paths = ReturnType<typeof localPaths>;

const installed = (paths: Paths) => existsSync(join(paths.install, READY));
const initialized = (paths: Paths) => existsSync(join(paths.data, READY));
const missing = (paths: Paths) => paths.archives.filter((archive) => !existsSync(archive.file));

/** Há como usar o servidor local: já montado, ou com os dois arquivos no cache. Nunca baixa. */
export function localAvailable(env: Env = process.env, platform = process.platform) {
  if (platform !== 'win32') return false;
  const paths = localPaths(env);
  return installed(paths) || missing(paths).length === 0;
}

/** Ambiente dos binários: sem variáveis do libpq nem segredos de quem chamou. */
export function serverEnv(paths: Paths, env: Env = process.env, password?: string) {
  const clean = Object.entries(env).filter(
    ([key]) => !/^PG|URL|TOKEN|SECRET|PASSWORD|KEY|CONNECTION_STRING/i.test(key),
  );
  const proj = join(paths.install, 'pgsql', 'share', 'contrib', 'postgis-3.7', 'proj');
  const result: Env = {
    ...Object.fromEntries(clean),
    PROJ_DATA: proj,
    PROJ_LIB: proj,
    PGCONNECT_TIMEOUT: '10',
    ...(password && { PGPASSWORD: password }),
  };
  // Nos apps, os tipos do Worker exigem variáveis dele no `ProcessEnv`.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  return result as NodeJS.ProcessEnv;
}

/** `windowsHide` sem herdar a saída: nenhuma janela, e o Ctrl+C do terminal não chega lá. */
function run(
  file: string,
  args: string[],
  { env, input }: { env?: NodeJS.ProcessEnv; input?: string } = {},
) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(file, args, { env, windowsHide: true });
    let output = '';
    let errors = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (errors += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0
        ? resolve(output)
        : reject(new Error(`${file} saiu com ${code}: ${errors.trim().slice(-2000)}`)),
    );
    child.stdin.end(input);
  });
}

const tool = (paths: Paths, name: string) => join(paths.bin, `${name}.exe`);

interface Secrets {
  superuser: string;
  owner: string;
}

const readSecrets = (paths: Paths) =>
  existsSync(paths.secrets)
    ? (JSON.parse(readFileSync(paths.secrets, 'utf8')) as Secrets)
    : undefined;

function createSecrets(paths: Paths) {
  const password = () => randomBytes(24).toString('base64url');
  const secrets = readSecrets(paths) ?? { superuser: password(), owner: password() };
  mkdirSync(dirname(paths.secrets), { recursive: true });
  writeFileSync(paths.secrets, JSON.stringify(secrets), { mode: 0o600 });
  return secrets;
}

const ownerUrl = ({ owner }: Secrets) =>
  `postgresql://${LOCAL_OWNER}:${owner}@127.0.0.1:${LOCAL_PORT}/${DATABASE}`;

/** O SQL vai pela entrada padrão: senhas não aparecem na linha de comando. */
function psql(paths: Paths, user: string, password: string, database: string, sql: string) {
  const args = ['-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1'];
  args.push('-p', String(LOCAL_PORT), '-U', user, '-d', database, '-f', '-');
  return run(tool(paths, 'psql'), args, {
    env: serverEnv(paths, process.env, password),
    input: sql,
  });
}

const answers = async (paths: Paths, secrets: Secrets) =>
  psql(paths, LOCAL_OWNER, secrets.owner, DATABASE, 'SELECT 1').then(
    () => true,
    () => false,
  );

/** `pg_ctl status`: 0 ligado; 3 parado; 4 sem pasta de dados. */
function isRunning(paths: Paths) {
  return new Promise<boolean>((resolve, reject) => {
    const child = spawn(tool(paths, 'pg_ctl'), ['-D', paths.data, 'status'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', reject);
    child.on('close', (code) => resolve(code === 0));
  });
}

async function startServer(paths: Paths) {
  mkdirSync(dirname(paths.log), { recursive: true });
  if (existsSync(paths.log) && statSync(paths.log).size > 5_000_000) rmSync(paths.log);
  const code = await new Promise<number | null>((resolve, reject) => {
    // O servidor herda este processo sem saída: continua ligado depois da execução.
    const child = spawn(
      tool(paths, 'pg_ctl'),
      ['-D', paths.data, '-l', paths.log, '-w', '-t', '120', 'start'],
      { stdio: 'ignore', windowsHide: true, env: serverEnv(paths) },
    );
    child.on('error', reject);
    child.on('close', resolve);
  });
  if (code !== 0) {
    const tail = existsSync(paths.log)
      ? readFileSync(paths.log, 'utf8').trim().split('\n').slice(-8).join('\n')
      : '';
    throw new Error(`O PostgreSQL local não ligou (porta ${LOCAL_PORT}). ${paths.log}:\n${tail}`);
  }
}

const stopServer = (paths: Paths) =>
  run(tool(paths, 'pg_ctl'), ['-D', paths.data, '-w', '-m', 'fast', 'stop']);

async function checksum(file: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** Monta o servidor numa pasta nova: binários da EDB mais o pacote do PostGIS. */
async function install(paths: Paths, log: (message: string) => void) {
  for (const { file, sha256 } of paths.archives) {
    if ((await checksum(file)) !== sha256) {
      throw new Error(`${file} não confere com o SHA-256 esperado. Baixe de novo.`);
    }
  }
  log('Montando o PostgreSQL local (uma vez por máquina)…');
  const staging = `${paths.install}.parcial-${process.pid}`;
  const bundle = join(staging, 'postgis');
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(bundle, { recursive: true });
  try {
    // O `tar` do Windows (bsdtar) abre zip.
    const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
    const [postgres, postgis] = paths.archives.map((archive) => archive.file);
    await run(tar, ['-xf', postgres!, '-C', staging, 'pgsql/bin', 'pgsql/lib', 'pgsql/share']);
    await run(tar, ['-xf', postgis!, '-C', bundle]);
    for (const folder of ['bin', 'lib', 'share']) {
      cpSync(join(bundle, POSTGIS_BUNDLE, folder), join(staging, 'pgsql', folder), {
        recursive: true,
        force: true,
      });
    }
    rmSync(bundle, { recursive: true, force: true });
    // No Neon o dono cria o PostGIS sem ser superusuário; aqui, a extensão é marcada confiável.
    appendFileSync(
      join(staging, 'pgsql', 'share', 'extension', 'postgis.control'),
      '\ntrusted = true\n',
    );
    writeFileSync(join(staging, READY), `${PG_BUILD} postgis ${POSTGIS_VERSION}\n`);
    rmSync(paths.install, { recursive: true, force: true });
    // O antivírus pode segurar arquivos recém-escritos por um instante.
    for (let attempt = 1; ; attempt++) {
      try {
        renameSync(staging, paths.install);
        break;
      } catch (error) {
        if (attempt >= 10) throw error;
        await delay(1000);
      }
    }
  } finally {
    rmSync(staging, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
}

export const SERVER_SETTINGS = `
# ADR 0004: banco de teste local.
listen_addresses = '127.0.0.1'
port = ${LOCAL_PORT}
unix_socket_directories = ''
timezone = 'GMT'
log_timezone = 'GMT'
# Várias worktrees ao mesmo tempo; migrações e restauração seguram muitas travas por transação.
max_connections = 200
max_locks_per_transaction = 256
shared_buffers = 128MB
# Dados de teste, descartáveis: sem espera de disco.
fsync = off
synchronous_commit = off
full_page_writes = off
`;

async function initialize(paths: Paths, log: (message: string) => void) {
  // Sobra de uma preparação interrompida: sem a marca, os dados não valem nada.
  if (existsSync(paths.data)) {
    if (await isRunning(paths)) await stopServer(paths);
    rmSync(paths.data, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
  log('Criando o banco local…');
  const secrets = createSecrets(paths);
  mkdirSync(dirname(paths.data), { recursive: true });
  const passwordFile = `${paths.data}.senha-${process.pid}`;
  writeFileSync(passwordFile, secrets.superuser, { mode: 0o600 });
  try {
    const args = ['-D', paths.data, '-U', SUPERUSER, `--pwfile=${passwordFile}`];
    args.push('--auth=scram-sha-256', '--encoding=UTF8', '--locale=C');
    args.push('--locale-provider=builtin', '--builtin-locale=C.UTF-8');
    await run(tool(paths, 'initdb'), args, { env: serverEnv(paths) });
  } finally {
    rmSync(passwordFile, { force: true });
  }
  appendFileSync(join(paths.data, 'postgresql.conf'), SERVER_SETTINGS);
  await startServer(paths);
  await psql(
    paths,
    SUPERUSER,
    secrets.superuser,
    'postgres',
    `CREATE ROLE ${LOCAL_OWNER} LOGIN NOSUPERUSER CREATEDB CREATEROLE BYPASSRLS PASSWORD '${secrets.owner}';
     GRANT ${NEON_OWNER_ROLES.join(', ')} TO ${LOCAL_OWNER};
     CREATE DATABASE ${DATABASE} OWNER ${LOCAL_OWNER};`,
  );
  writeFileSync(join(paths.data, READY), '');
}

/** Bancos que execuções interrompidas deixaram: ao ligar o servidor, ninguém os usa. */
async function dropLeftovers(paths: Paths, secrets: Secrets) {
  const sql = (text: string) => psql(paths, SUPERUSER, secrets.superuser, 'postgres', text);
  const names = await sql(
    `SELECT datname FROM pg_database WHERE datname LIKE 'imobiliary\\_test%'`,
  );
  for (const name of names.split(/\r?\n/).filter(Boolean)) {
    await sql(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  }
}

/** Uma preparação por vez na máquina, entre worktrees (a mesma trava do `verify`). */
async function locked<T>(task: () => Promise<T>) {
  const module = pathToFileURL(join(workspaceRoot, 'scripts', 'machine-lock.mjs')).href;
  const { acquireLock } = (await import(/* @vite-ignore */ module)) as {
    acquireLock: (options: object) => Promise<{ release: () => Promise<void> }>;
  };
  const lock = await acquireLock({
    name: 'imobiliary-banco-local',
    timeoutMs: 10 * 60_000,
    pollMs: 500,
    log: () => console.error('Aguardando outro processo preparar o banco local…'),
  });
  try {
    return await task();
  } finally {
    await lock.release();
  }
}

/** Monta, cria e liga o que faltar. Pode ser chamado por várias worktrees ao mesmo tempo. */
export async function startLocalServer(
  env: Env = process.env,
  log: (message: string) => void = console.error,
): Promise<string> {
  const paths = localPaths(env);
  if (!localAvailable(env)) {
    throw new Error(
      process.platform !== 'win32'
        ? 'O banco local só é montado no Windows: use TEST_DATABASE_URL ou DATABASE_URL.'
        : 'Faltam arquivos do banco local. Baixe de:\n' +
            missing(paths)
              .map(({ url, file, sha256 }) => `  ${url}\n    para ${file} (SHA-256 ${sha256})`)
              .join('\n'),
    );
  }
  return locked(async () => {
    if (!installed(paths)) await install(paths, log);
    if (!initialized(paths)) await initialize(paths, log);
    const secrets = readSecrets(paths);
    if (!secrets) {
      throw new Error(`Faltam as senhas (${paths.secrets}): apague ${paths.data} e ligue de novo.`);
    }
    if (!(await isRunning(paths))) {
      await startServer(paths);
      await dropLeftovers(paths, secrets);
    }
    if (!(await answers(paths, secrets))) {
      throw new Error(
        `O PostgreSQL local não respondeu na porta ${LOCAL_PORT}: veja ${paths.log}.`,
      );
    }
    return ownerUrl(secrets);
  });
}

/** Conexão do dono no servidor local, ligando se preciso; `undefined` se não há como usá-lo. */
export async function ensureLocalServer(env: Env = process.env): Promise<string | undefined> {
  if (!localAvailable(env)) return undefined;
  const paths = localPaths(env);
  const secrets = readSecrets(paths);
  if (installed(paths) && initialized(paths) && secrets && (await answers(paths, secrets))) {
    return ownerUrl(secrets);
  }
  return startLocalServer(env);
}

export async function localStatus(env: Env = process.env) {
  const paths = localPaths(env);
  const running = installed(paths) && initialized(paths) && (await isRunning(paths));
  const secrets = readSecrets(paths);
  const query = `SELECT count(*) FROM pg_stat_activity WHERE datname LIKE 'imobiliary\\_test%'`;
  const connections =
    running && secrets ? Number(await psql(paths, LOCAL_OWNER, secrets.owner, DATABASE, query)) : 0;
  return {
    available: localAvailable(env),
    installed: installed(paths),
    running,
    connections,
    port: LOCAL_PORT,
    data: paths.data,
    log: paths.log,
  };
}

/** Recusa com testes conectados, a menos que `force`. Devolve se havia o que desligar. */
export async function stopLocalServer(env: Env = process.env, { force = false } = {}) {
  const paths = localPaths(env);
  if (!installed(paths)) return false;
  return locked(async () => {
    const { running, connections } = await localStatus(env);
    if (!running) return false;
    if (connections > 0 && !force) {
      throw new Error(
        `Há ${connections} conexão(ões) de teste abertas. Use --force para desligar.`,
      );
    }
    await stopServer(paths);
    return true;
  });
}
