#!/usr/bin/env node
// Corpo do hook `pre-push`: o git informa em stdin o que vai ser enviado, uma ref por linha.
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verify, withoutGitLocation } from './verify.mjs';

/** Commits enviados. Exclusão de ref (sha só de zeros) não envia código. */
export const pushedShas = (input) =>
  input
    .split('\n')
    .map((line) => line.trim().split(/\s+/)[1])
    .filter((sha) => sha && !/^0+$/.test(sha));

async function main() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const shas = pushedShas(input);
  if (!shas.length) return 0;

  const root = join(import.meta.dirname, '..');
  const git = (...args) =>
    spawnSync('git', args, {
      cwd: root,
      env: withoutGitLocation(process.env),
      encoding: 'utf8',
    }).stdout.trim();
  if (shas.some((sha) => sha !== git('rev-parse', 'HEAD')) || git('status', '--porcelain'))
    console.warn(
      'Atenção: o verify testa os arquivos desta worktree, que diferem do que está sendo ' +
        'enviado (há mudanças fora do commit ou o push é de outro commit).',
    );
  return verify();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
