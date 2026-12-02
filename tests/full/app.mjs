// Serve o app já construído com `wrangler dev` (Miniflare), numa porta livre e com estado
// temporário. O Hyperdrive local aponta para o banco informado.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { HYPERDRIVE_VAR } from '../../scripts/local-env.mjs';
import { killTree, spawnTree } from '../../scripts/process.mjs';

const APP = fileURLToPath(new URL('../../apps/web', import.meta.url));

export async function subirApp({ databaseUrl, timeoutMs = 120_000 }) {
  const config = join('dist', 'server', 'wrangler.json');
  if (!existsSync(join(APP, config)))
    throw new Error('App sem build: rode `pnpm turbo run build --filter=@imobiliary/web`.');
  // O Hyperdrive local não conhece `verify-full`; `require` pede o mesmo TLS.
  const banco = new URL(databaseUrl);
  if (banco.searchParams.get('sslmode') === 'verify-full')
    banco.searchParams.set('sslmode', 'require');

  const estado = mkdtempSync(join(tmpdir(), 'imobiliary-app-'));
  const filho = spawnTree(
    process.execPath,
    [
      join(APP, 'node_modules', 'wrangler', 'bin', 'wrangler.js'),
      ...['dev', '--config', config, '--port', '0', '--inspector-port', '0'],
      ...['--persist-to', estado],
    ],
    {
      cwd: APP,
      env: { ...process.env, [HYPERDRIVE_VAR]: banco.href },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let log = '';
  filho.stdout.on('data', (parte) => (log += parte));
  filho.stderr.on('data', (parte) => (log += parte));

  const parar = async () => {
    if (filho.exitCode === null && filho.signalCode === null) {
      const saiu = new Promise((ok) => filho.once('exit', ok));
      killTree(filho);
      await saiu;
    }
    rmSync(estado, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  };

  // O wrangler escolhe a porta e a anuncia: outra worktree não tem como tomá-la.
  const limite = Date.now() + timeoutMs;
  let pronto;
  while (!(pronto = /Ready on .*?(http:\/\/(?:127\.0\.0\.1|localhost):\d+)/.exec(log))) {
    if (Date.now() > limite || filho.exitCode !== null) {
      await parar();
      throw new Error(`wrangler dev não subiu:\n${log}`);
    }
    await esperar(100);
  }
  return { url: pronto[1], log: () => log, parar };
}
