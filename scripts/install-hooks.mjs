#!/usr/bin/env node
// Roda no `pnpm i` (script `prepare`): aponta o `core.hooksPath` para `scripts/git-hooks`.
// A configuração é do repositório e vale para todas as worktrees; o caminho é relativo, então
// cada uma usa os hooks da própria branch (branch sem a pasta, sem hook).
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { withoutGitLocation } from './verify.mjs';

export const HOOKS_PATH = 'scripts/git-hooks';

/** Nunca derruba a instalação nem troca hooks que já existiam: avisa e devolve o motivo. */
export async function installHooks(root, { env = process.env, log = console.warn } = {}) {
  if (!existsSync(join(root, '.git'))) return 'sem-git';
  const git = (...args) =>
    spawnSync('git', args, { cwd: root, env: withoutGitLocation(env), encoding: 'utf8' });
  const skip = (reason, why) => {
    log(`Hook pre-push NÃO instalado: ${why} Rode \`pnpm verify\` antes de cada push.`);
    return reason;
  };

  const common = git('rev-parse', '--git-common-dir');
  if (common.status !== 0) return skip('sem-git', 'o git não respondeu.');
  const current = git('config', '--get', 'core.hooksPath').stdout.trim();
  if (current === HOOKS_PATH) return 'ja-instalado';
  if (current) return skip('outro-caminho', `core.hooksPath já aponta para "${current}".`);
  const dir = join(resolve(root, common.stdout.trim()), 'hooks');
  const own = existsSync(dir) ? readdirSync(dir).filter((file) => !file.endsWith('.sample')) : [];
  if (own.length) return skip('hooks-proprios', `há hooks próprios em ${dir} (${own.join(', ')}).`);

  // Outra worktree instalando ao mesmo tempo segura o `config.lock` por instantes.
  for (let attempt = 1; ; attempt++) {
    const result = git('config', '--local', 'core.hooksPath', HOOKS_PATH);
    if (result.status === 0) return 'instalado';
    if (attempt >= 5) return skip('erro', result.stderr.trim());
    await delay(200 * attempt);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await installHooks(join(import.meta.dirname, '..'));
}
