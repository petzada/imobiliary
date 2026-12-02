// Escolha do banco de teste (ADR 0004): precedência, quando o local vale e como ele é fechado.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { localAvailable, localPaths, SERVER_SETTINGS, serverEnv } from '../src/testing/local';
import { resolveTestDatabase } from '../src/testing/url';

const base = mkdtempSync(join(tmpdir(), 'imobiliary-banco-teste-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const NEON = 'postgres://neon/db';
const local = (url?: string) => () => Promise.resolve(url);

describe('precedência', () => {
  const resolve = (env: Record<string, string>, server?: string) =>
    resolveTestDatabase({ env, root: base, local: local(server) });

  it('TEST_DATABASE_URL explícita, depois o banco local, depois a DATABASE_URL', async () => {
    const env = { TEST_DATABASE_URL: 'postgres://explicita/db', DATABASE_URL: NEON };
    expect(await resolve(env, 'postgres://local/db')).toEqual({
      url: env.TEST_DATABASE_URL,
      source: 'TEST_DATABASE_URL',
    });
    expect(await resolve({ DATABASE_URL: NEON }, 'postgres://local/db')).toEqual({
      url: 'postgres://local/db',
      source: 'local',
    });
    expect(await resolve({ DATABASE_URL: NEON })).toEqual({ url: NEON, source: 'DATABASE_URL' });
  });

  it('a TEST_DATABASE_URL também vale pelo .dev.vars, e sem banco nenhum falha', async () => {
    await expect(resolve({})).rejects.toThrow(/DATABASE_URL não encontrada/);
    writeFileSync(join(base, '.dev.vars'), 'TEST_DATABASE_URL=postgres://arquivo/db\n');
    expect((await resolve({}, 'postgres://local/db')).url).toBe('postgres://arquivo/db');
  });
});

describe('banco local', () => {
  const env = { PIPELINE_CACHE: join(base, 'cache') };
  const paths = localPaths(env, base);

  it('só vale no Windows e com os dois arquivos no cache: nunca baixa sozinho', () => {
    expect(localAvailable(env, 'win32')).toBe(false);
    for (const { file } of paths.archives) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, '');
    }
    expect(localAvailable(env, 'win32')).toBe(true);
    expect(localAvailable(env, 'linux')).toBe(false);
  });

  it('guarda as senhas fora do repositório e escuta só em 127.0.0.1', () => {
    expect(paths.secrets.startsWith(join(base, '.imobiliary'))).toBe(true);
    expect(paths.data.startsWith(env.PIPELINE_CACHE)).toBe(true);
    expect(SERVER_SETTINGS).toContain("listen_addresses = '127.0.0.1'");
  });

  it('não passa conexões nem segredos de quem chamou para o servidor', () => {
    const clean = serverEnv(paths, {
      SystemRoot: 'C:\\Windows',
      DATABASE_URL: 'segredo',
      PGHOST: 'outro',
      IP_HASH_SALT_SECRET: 'segredo',
      ANTHROPIC_API_KEY: 'segredo',
      CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: 'segredo',
    });
    expect(Object.keys(clean).sort()).toEqual([
      'PGCONNECT_TIMEOUT',
      'PROJ_DATA',
      'PROJ_LIB',
      'SystemRoot',
    ]);
  });
});
