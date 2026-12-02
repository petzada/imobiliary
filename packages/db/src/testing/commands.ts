/// <reference types="node" />
// `pnpm db:local start|stop|status` e `pnpm db:test:neon` (ADR 0004).
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { resolveDatabaseUrl, workspaceRoot } from '../env';
import { LOCAL_PORT, localStatus, startLocalServer, stopLocalServer } from './local';

export async function localCommand(action: string | undefined, { force = false } = {}) {
  if (action === 'start') {
    await startLocalServer(process.env, console.log);
    console.log(`PostgreSQL local ligado em 127.0.0.1:${LOCAL_PORT}.`);
    return;
  }
  if (action === 'stop') {
    const stopped = await stopLocalServer(process.env, { force });
    console.log(
      stopped ? 'PostgreSQL local desligado.' : 'O PostgreSQL local já estava desligado.',
    );
    return;
  }
  if (action !== 'status') throw new Error('Use: pnpm db:local start|stop|status [--force]');
  const status = await localStatus();
  if (!status.available) {
    console.log(
      'PostgreSQL local indisponível: faltam arquivos (`pnpm db:local start` diz quais).',
    );
    return;
  }
  console.log(
    status.running
      ? `Ligado em 127.0.0.1:${status.port}, ${status.connections} conexão(ões) de teste.`
      : `Desligado${status.installed ? '' : ' (ainda não montado)'}.`,
  );
  console.log(`Dados: ${status.data}\nLog: ${status.log}`);
}

/** A suíte de `packages/db` contra a `DATABASE_URL` do Neon, com o pooler de verdade. */
export function testNeon(files: string[]) {
  const url = resolveDatabaseUrl();
  if (!new URL(url).hostname.endsWith('.neon.tech')) {
    throw new Error('A DATABASE_URL não é do Neon.');
  }
  const vitest = join(workspaceRoot, 'node_modules', 'vitest', 'vitest.mjs');
  const child = spawn(process.execPath, [vitest, 'run', ...files], {
    cwd: resolve(import.meta.dirname, '../..'),
    stdio: 'inherit',
    env: { ...process.env, TEST_DATABASE_URL: url },
  });
  return new Promise<number>((done, reject) => {
    child.on('error', reject);
    child.on('exit', (code) => done(code ?? 1));
  });
}
