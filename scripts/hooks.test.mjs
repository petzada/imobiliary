// O hook de verdade, num repositório temporário com remoto e worktree. O `pre-push.mjs` de
// cada cópia é trocado por um que só registra de onde rodou e devolve o código pedido.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { HOOK, installHooks } from './install-hooks.mjs';
import { pushedShas } from './pre-push.mjs';
import { childEnv, withoutGitLocation } from './verify.mjs';

vi.setConfig({ testTimeout: 60_000 });

const base = mkdtempSync(join(tmpdir(), 'hooks-'));
afterAll(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

// Isolado da configuração de quem roda o teste.
const globalConfig = join(base, 'gitconfig');
writeFileSync(globalConfig, '[user]\n\tname = t\n\temail = t@exemplo.invalid\n');
const env = {
  ...withoutGitLocation(process.env),
  GIT_CONFIG_GLOBAL: globalConfig,
  GIT_CONFIG_NOSYSTEM: '1',
};
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' });
const silent = { env, log: () => undefined };

function repository(name) {
  const dir = join(base, name);
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  writeFileSync(
    join(dir, 'scripts', 'pre-push.mjs'),
    "import { appendFileSync } from 'node:fs';\n" +
      "appendFileSync(process.env.REGISTRO, process.cwd() + '\\n');\n" +
      'process.exit(Number(process.env.CODIGO));\n',
  );
  git(base, 'init', '-q', '-b', 'main', dir);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'inicio');
  return dir;
}

describe('hook pre-push', () => {
  it('é instalado uma vez, roda no push do repositório e da worktree e barra quando falha', () => {
    const main = repository('principal');
    const remote = join(base, 'remoto.git');
    git(base, 'init', '-q', '--bare', remote);
    git(main, 'remote', 'add', 'origin', remote);
    const worktree = join(base, 'arvore');
    git(main, 'worktree', 'add', '-q', '-b', 'issue', worktree);

    // Instalado a partir da worktree (`.git` é um arquivo), vale para os dois.
    expect(installHooks(worktree, silent)).toBe('instalado');
    expect(installHooks(main, silent)).toBe('ja-instalado');

    const registry = join(base, 'registro.txt');
    const push = (cwd, code, ref) =>
      spawnSync('git', ['push', '-q', 'origin', ref], {
        cwd,
        env: { ...env, REGISTRO: registry, CODIGO: String(code) },
        encoding: 'utf8',
      });
    expect(push(main, 1, 'main').status).not.toBe(0);
    expect(git(remote, 'branch', '--list')).toBe('');
    expect(push(worktree, 0, 'issue').status).toBe(0);
    expect(git(remote, 'branch', '--list')).toContain('issue');

    // `core.hooksPath` apontando, por extenso, para a própria pasta de hooks não atrapalha.
    git(main, 'config', 'core.hooksPath', join(main, '.git', 'hooks'));
    expect(installHooks(worktree, silent)).toBe('ja-instalado');
    expect(push(main, 1, 'main').status).not.toBe(0);

    const ran = readFileSync(registry, 'utf8').trim().split('\n');
    expect(ran.map((dir) => dir.split(/[\\/]/).at(-1))).toEqual([
      'principal',
      'arvore',
      'principal',
    ]);

    // Branch anterior a este hook continua podendo enviar, e é avisada.
    git(worktree, 'switch', '-qc', 'antiga');
    git(worktree, 'rm', '-q', 'scripts/pre-push.mjs');
    git(worktree, 'commit', '-qm', 'sem verificador');
    const old = push(worktree, 1, 'antiga');
    expect(old.status).toBe(0);
    expect(old.stderr).toContain('nada foi verificado');
  });

  it('não troca configuração nem hook de outra origem', () => {
    const other = repository('com-caminho');
    git(other, 'config', 'core.hooksPath', '.meus-hooks');
    expect(installHooks(other, silent)).toBe('hooks-path');
    expect(git(other, 'config', 'core.hooksPath').trim()).toBe('.meus-hooks');
    expect(existsSync(join(other, '.git', 'hooks', 'pre-push'))).toBe(false);

    const own = repository('com-hook');
    const file = join(own, '.git', 'hooks', 'pre-push');
    writeFileSync(file, '#!/bin/sh\n');
    expect(installHooks(own, silent)).toBe('hook-proprio');
    expect(readFileSync(file, 'utf8')).toBe('#!/bin/sh\n');
  });

  it('atualiza uma versão antiga do próprio hook', () => {
    const dir = repository('antigo');
    const file = join(dir, '.git', 'hooks', 'pre-push');
    writeFileSync(file, HOOK.replace('exec node', 'node'));
    expect(installHooks(dir, silent)).toBe('instalado');
    expect(readFileSync(file, 'utf8')).toBe(HOOK);
  });

  it('fora de um repositório git não faz nada', () => {
    expect(installHooks(base, silent)).toBe('sem-git');
  });
});

describe('pushedShas', () => {
  it('ignora exclusão de ref e entrada vazia', () => {
    const zeros = '0'.repeat(40);
    expect(pushedShas('')).toEqual([]);
    expect(pushedShas(`(delete) ${zeros} refs/heads/x abc\n`)).toEqual([]);
    expect(pushedShas(`refs/heads/x abc123 refs/heads/x ${zeros}\n`)).toEqual(['abc123']);
  });
});

describe('ambiente do verify', () => {
  it('passa o banco, limita o Vitest e solta o GIT_DIR do hook', () => {
    const result = childEnv({ GIT_DIR: 'x', PATH: 'p' }, 'postgresql://exemplo.invalid/db');
    expect(result).toEqual({
      PATH: 'p',
      DATABASE_URL: 'postgresql://exemplo.invalid/db',
      TEST_DATABASE_URL: 'postgresql://exemplo.invalid/db',
      VITEST_MAX_WORKERS: '4',
    });
    expect(childEnv({ VITEST_MAX_WORKERS: '2' }, 'u').VITEST_MAX_WORKERS).toBe('2');
  });
});

describe('pnpm verify sem banco', () => {
  it('falha antes de tudo, dizendo o que falta', () => {
    // Cópia mínima do repositório: sem banco local no cache, sem DATABASE_URL no ambiente nem
    // em .dev.vars.
    const bare = join(base, 'sem-banco');
    const root = join(import.meta.dirname, '..');
    for (const file of [
      'scripts/verify.mjs',
      'scripts/machine-lock.mjs',
      'scripts/process.mjs',
      'packages/db/src/env.ts',
      'packages/db/src/backup/pg-build.ts',
      'packages/db/src/testing/local.ts',
      'packages/db/src/testing/url.ts',
    ]) {
      mkdirSync(join(bare, file, '..'), { recursive: true });
      copyFileSync(join(root, file), join(bare, file));
    }
    mkdirSync(join(bare, 'node_modules', 'turbo', 'bin'), { recursive: true });
    writeFileSync(join(bare, 'node_modules', 'turbo', 'bin', 'turbo'), '');
    writeFileSync(join(bare, 'package.json'), '{"type":"module"}');
    const withoutDatabase = { ...env };
    delete withoutDatabase.DATABASE_URL;
    delete withoutDatabase.TEST_DATABASE_URL;
    delete withoutDatabase.PIPELINE_CACHE;
    const result = spawnSync(process.execPath, ['scripts/verify.mjs'], {
      cwd: bare,
      env: withoutDatabase,
      encoding: 'utf8',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/DATABASE_URL não encontrada[\s\S]*\.dev\.vars/);
  });
});
