import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { directConnectionString, resolveDatabaseUrl } from '../src/env';

const base = mkdtempSync(join(tmpdir(), 'imobiliary-env-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const main = join(base, 'repo');
const worktree = join(base, 'repo', '.claude', 'worktrees', 'agente');
mkdirSync(worktree, { recursive: true });
writeFileSync(
  join(worktree, '.git'),
  `gitdir: ${join(main, '.git', 'worktrees', 'agente').replaceAll('\\', '/')}\n`,
);
const resolve = (env: Record<string, string> = {}) => resolveDatabaseUrl({ env, root: worktree });

describe('resolveDatabaseUrl', () => {
  it('falha com mensagem clara quando não há DATABASE_URL', () => {
    expect(() => resolve()).toThrow(/DATABASE_URL não encontrada.*\.dev\.vars/s);
  });

  it('prefere o ambiente, depois a worktree e por fim o repositório principal', () => {
    writeFileSync(join(main, '.dev.vars'), '# local\nDATABASE_URL=postgres://principal/db\n');
    expect(resolve()).toBe('postgres://principal/db');
    writeFileSync(join(worktree, '.dev.vars'), 'DATABASE_URL="postgres://worktree/db"\n');
    expect(resolve()).toBe('postgres://worktree/db');
    expect(resolve({ DATABASE_URL: 'postgres://ambiente/db' })).toBe('postgres://ambiente/db');
  });
});

describe('directConnectionString', () => {
  it('tira o pooler do Neon e mantém outros servidores', () => {
    expect(
      directConnectionString('postgres://u@ep-x-pooler.sa-east-1.aws.neon.tech/db?sslmode=require'),
    ).toBe('postgres://u@ep-x.sa-east-1.aws.neon.tech/db?sslmode=verify-full');
    expect(directConnectionString('postgres://u@localhost:5432/db')).toBe(
      'postgres://u@localhost:5432/db',
    );
  });
});
