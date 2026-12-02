// O Turborepo ignora em silêncio um pacote sem o script pedido: este teste garante
// que todo app e pacote segue o padrão e entra no `pnpm verify`.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

const workspaces = ['apps', 'packages'].flatMap((group) =>
  readdirSync(join(root, group))
    .map((name) => ({ group, name, dir: join(root, group, name) }))
    .filter(({ dir }) => existsSync(join(dir, 'package.json'))),
);

// Um arquivo ignorado passa no `pnpm verify` local e some do commit.
it('o git não ignora código-fonte', () => {
  const ignored = execFileSync(
    'git',
    [
      ...['ls-files', '--others', '--ignored', '--exclude-standard', '--'],
      ...[':(glob)apps/*/src/**', ':(glob)packages/*/src/**'],
    ],
    { cwd: root, encoding: 'utf8' },
  );
  expect(ignored.split('\n').filter((file) => file && !file.endsWith('.gen.ts'))).toEqual([]);
});

describe.each(workspaces)('$group/$name', ({ group, name, dir }) => {
  const pkg = readJson(join(dir, 'package.json'));

  it('é privado e se chama @imobiliary/<pasta>', () => {
    expect(pkg.name).toBe(`@imobiliary/${name}`);
    expect(pkg.private).toBe(true);
  });

  it('declara os scripts do pnpm verify', () => {
    const required = ['lint', 'typecheck', 'test', ...(group === 'apps' ? ['build'] : [])];
    expect(Object.keys(pkg.scripts)).toEqual(expect.arrayContaining(required));
  });

  it('estende o tsconfig base', () => {
    expect(readJson(join(dir, 'tsconfig.json')).extends).toBe('../../tsconfig.base.json');
  });
});
