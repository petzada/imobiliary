// O Turborepo ignora em silêncio um pacote sem o script pedido: este teste garante
// que todo app e pacote segue o padrão e entra no `pnpm verify`.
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
