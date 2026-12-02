#!/usr/bin/env node
// `pnpm verify` e `pnpm verify:full` (docs/adr/0002-execucao-local.md). Uma execução por vez na
// máquina inteira, porque várias worktrees disputam a mesma memória. Nada é repetido nem pulado.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { acquireLock } from './machine-lock.mjs';
import { runNode } from './process.mjs';

const root = join(import.meta.dirname, '..');

// `packages/db` importa sem extensão (como o Vite e o tsc resolvem); aqui o Node roda o
// TypeScript direto e precisa desta ajuda.
registerHooks({
  resolve(specifier, context, next) {
    const bare = specifier.startsWith('.') && !/\.\w+$/.test(specifier);
    return next(
      bare && context.parentURL?.endsWith('.ts') ? `${specifier}.ts` : specifier,
      context,
    );
  },
});

export const TASKS = ['lint', 'lint:root', 'typecheck', 'test', 'test:root', 'build'];

// Um hook do git exporta estas variáveis: os testes que chamam o git não podem herdá-las.
export const GIT_LOCATION_VARS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_COMMON_DIR',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_NAMESPACE',
  'GIT_PREFIX',
];

export const withoutGitLocation = (env) =>
  Object.fromEntries(Object.entries(env).filter(([key]) => !GIT_LOCATION_VARS.includes(key)));

export function childEnv(env, databaseUrl) {
  return {
    ...withoutGitLocation(env),
    // O servidor de teste (ADR 0004) vale para tudo o que o verify roda, inclusive o que lê a
    // `DATABASE_URL`: nada vai parar no banco de desenvolvimento por engano.
    DATABASE_URL: databaseUrl,
    TEST_DATABASE_URL: databaseUrl,
    // Sem teto, cada pacote abre um processo do Vitest por núcleo, vários pacotes ao mesmo tempo.
    VITEST_MAX_WORKERS: env.VITEST_MAX_WORKERS || '4',
  };
}

const positive = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback);
const seconds = (ms) => `${Math.round(ms / 1000)} s`;

/** Devolve o código de saída. `args` vão para o Turborepo (ex.: `--force`). */
export async function verify({ full = false, args = [], env = process.env } = {}) {
  const name = full ? 'verify:full' : 'verify';
  const turbo = join(root, 'node_modules', 'turbo', 'bin', 'turbo');
  let database;
  try {
    if (!existsSync(turbo)) throw new Error('Dependências ausentes nesta worktree: rode `pnpm i`.');
    const server = await import('../packages/db/src/testing/url.ts');
    database = await server.resolveTestDatabase({ env, root });
    console.log(`${name}: ${server.describeTestServer(database)}`);
  } catch (error) {
    console.error(`${name}: ${error.message}`);
    return 1;
  }

  const lock = await acquireLock({
    slots: positive(env.VERIFY_SLOTS, 1),
    timeoutMs: positive(env.VERIFY_WAIT_MINUTES, 60) * 60_000,
  });
  const start = Date.now();
  try {
    const options = { cwd: root, env: childEnv(env, database.url) };
    // `--continue`: uma falha não interrompe os testes dos outros pacotes no meio (o que
    // deixaria bancos temporários para trás) e o relatório mostra todas de uma vez.
    let code = await runNode(
      [
        turbo,
        'run',
        ...TASKS,
        '--output-logs=errors-only',
        '--continue=dependencies-successful',
        ...args,
      ],
      options,
    );
    // JS inicial da vitrine contra o teto da PRD §9.7, em segundos, sem subir o app.
    if (code === 0) code = await runNode(['scripts/orcamento-js.mjs'], options);
    if (code === 0) {
      if (full)
        console.log(`verify: OK em ${seconds(Date.now() - start)}. Seguindo para o verify:full.`);
      // Depois do build: as checagens legais no DOM (E18-05) barram o push também no `verify`.
      code = await runNode(['--import', 'tsx', 'full/run.mjs', ...(full ? [] : ['legal'])], {
        ...options,
        cwd: join(root, 'tests'),
      });
    }
    console.log(
      `${name}: ${code === 0 ? 'OK' : 'FALHOU'} em ${seconds(Date.now() - start)}` +
        ` (fila: ${seconds(lock.waitedMs)})`,
    );
    return code;
  } finally {
    await lock.release();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  process.exitCode = await verify({
    full: args.includes('--full'),
    args: args.filter((arg) => arg !== '--full'),
  });
}
