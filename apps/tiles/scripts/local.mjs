// Onde fica o R2 local, comum ao servidor (`dev`) e à publicação (`r2:put`).
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Pasta de onde o comando foi chamado (o pnpm troca o cwd para a do pacote). */
export const fromCaller = (path) => resolve(process.env.INIT_CWD ?? process.cwd(), path);

/** Raiz do checkout principal: a mesma para todas as worktrees. */
function mainCheckout() {
  const gitDir = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    cwd: appDir,
    encoding: 'utf8',
  });
  return dirname(gitDir.trim());
}

/** `--persist-to` → `$PIPELINE_CACHE/r2` → `<checkout principal>/pipeline/.cache/r2`. */
export function persistDir(flag) {
  if (flag) return fromCaller(flag);
  const cache = process.env.PIPELINE_CACHE;
  return join(cache ? fromCaller(cache) : join(mainCheckout(), 'pipeline', '.cache'), 'r2');
}

/** Separa `--persist-to <dir>` dos demais argumentos. */
export function takePersistFlag(args) {
  const rest = args.filter((arg) => arg !== '--');
  const at = rest.indexOf('--persist-to');
  if (at === -1) return { persist: persistDir(), rest };
  const [, value] = rest.splice(at, 2);
  if (!value) throw new Error('--persist-to precisa de uma pasta');
  return { persist: persistDir(value), rest };
}
