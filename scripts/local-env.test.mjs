import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { applyLocalEnv, HYPERDRIVE_VAR } from './local-env.mjs';

const dir = mkdtempSync(join(tmpdir(), 'local-env-'));
const file = join(dir, '.dev.vars');
writeFileSync(file, 'DATABASE_URL="postgresql://u:p@exemplo.invalid/db?sslmode=require"\n');
afterAll(() => rmSync(dir, { recursive: true }));

describe('applyLocalEnv', () => {
  it('usa o DATABASE_URL do .dev.vars', () => {
    const env = {};
    applyLocalEnv(env, file);
    expect(env[HYPERDRIVE_VAR]).toBe('postgresql://u:p@exemplo.invalid/db?sslmode=require');
  });

  it('prefere o ambiente ao arquivo', () => {
    const env = { DATABASE_URL: 'postgresql://ambiente' };
    applyLocalEnv(env, file);
    expect(env[HYPERDRIVE_VAR]).toBe('postgresql://ambiente');
  });

  it('respeita a variável do Hyperdrive já definida', () => {
    const env = { [HYPERDRIVE_VAR]: 'postgresql://definida', DATABASE_URL: 'postgresql://outra' };
    applyLocalEnv(env, file);
    expect(env[HYPERDRIVE_VAR]).toBe('postgresql://definida');
  });

  it('não define nada sem banco configurado', () => {
    const env = {};
    applyLocalEnv(env, join(dir, 'inexistente'));
    expect(env).toEqual({});
  });
});
