// O Turborepo ignora em silêncio um pacote sem o script pedido: este teste garante
// que todo app e pacote segue o padrão e entra no `pnpm verify`.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveConfig } from 'vitest/node';
import shared from '../vitest.shared.ts';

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

// Todos os workspaces do pnpm-workspace.yaml que testam com o Vitest.
const withVitest = [
  ...workspaces.map(({ dir }) => dir),
  ...['tests', 'pipeline', 'assets/3d'].map((path) => join(root, path)),
].filter(
  (dir) =>
    existsSync(join(dir, 'package.json')) &&
    readJson(join(dir, 'package.json')).scripts?.test?.includes('vitest'),
);

// Pacote sem configuração herdaria os 5 s padrão, que estouram com a máquina carregada.
it.each(withVitest.map((dir) => [relative(root, dir).replaceAll('\\', '/'), dir]))(
  '%s usa os prazos de vitest.shared.ts',
  async (path, dir) => {
    const { test } = await resolveConfig({ root: dir });
    const hint = `crie o vitest.config.mjs de ${path} partindo de vitest.shared.ts`;
    expect(test.testTimeout, hint).toBeGreaterThanOrEqual(shared.test.testTimeout);
    expect(test.hookTimeout, hint).toBeGreaterThanOrEqual(shared.test.hookTimeout);
  },
);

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
