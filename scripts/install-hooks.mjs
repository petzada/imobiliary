#!/usr/bin/env node
// Roda no `pnpm i` (script `prepare`): grava o `pre-push` na pasta de hooks do repositório, que o
// git usa em todas as worktrees. O arquivo só repassa para o `scripts/pre-push.mjs` da worktree
// que está enviando. Não usa `core.hooksPath`: ferramentas que criam worktrees o reescrevem com o
// caminho absoluto do repositório principal, e o hook deixa de rodar sem aviso.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withoutGitLocation } from './verify.mjs';

const MARKER = '# imobiliary:pre-push';

export const HOOK = `#!/bin/sh
${MARKER} (gravado pelo pnpm i, scripts/install-hooks.mjs). O git roda na raiz da worktree.
if [ ! -f scripts/pre-push.mjs ]; then
  echo "pre-push: esta branch não tem scripts/pre-push.mjs; nada foi verificado." >&2
  exit 0
fi
exec node scripts/pre-push.mjs "$@"
`;

/** Nunca derruba a instalação nem troca hooks de outra origem: avisa e devolve o motivo. */
export function installHooks(root, { env = process.env, log = console.warn } = {}) {
  if (!existsSync(join(root, '.git'))) return 'sem-git';
  const git = (...args) =>
    spawnSync('git', args, { cwd: root, env: withoutGitLocation(env), encoding: 'utf8' });
  const skip = (reason, why) => {
    log(`Hook pre-push NÃO instalado: ${why} Rode \`pnpm verify\` antes de cada push.`);
    return reason;
  };

  const common = git('rev-parse', '--git-common-dir');
  if (common.status !== 0) return skip('sem-git', 'o git não respondeu.');
  const dir = join(resolve(root, common.stdout.trim()), 'hooks');
  const configured = git('config', '--get', 'core.hooksPath').stdout.trim();
  if (configured && relative(resolve(root, configured), dir) !== '')
    return skip(
      'hooks-path',
      `core.hooksPath aponta para "${configured}", e o git ignora ${dir}. Se o valor não é ` +
        'seu, remova-o no repositório principal (git config --unset core.hooksPath) e rode ' +
        '`pnpm run prepare`.',
    );

  const file = join(dir, 'pre-push');
  const current = existsSync(file) ? readFileSync(file, 'utf8') : null;
  if (current === HOOK) return 'ja-instalado';
  if (current !== null && !current.includes(MARKER))
    return skip('hook-proprio', `já existe outro hook em ${file}.`);
  try {
    mkdirSync(dir, { recursive: true });
    // Troca atômica: um push em outra worktree nunca lê o arquivo pela metade.
    const draft = `${file}.${process.pid}`;
    writeFileSync(draft, HOOK);
    chmodSync(draft, 0o755);
    renameSync(draft, file);
  } catch (error) {
    return skip('erro', error.message);
  }
  return 'instalado';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  installHooks(join(import.meta.dirname, '..'));
}
