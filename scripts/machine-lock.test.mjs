import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { acquireLock } from './machine-lock.mjs';

// Nome próprio: o teste roda dentro do `pnpm verify`, que segura a trava de verdade.
const options = (extra) => ({
  name: `teste-${randomBytes(6).toString('hex')}`,
  pollMs: 20,
  log: () => undefined,
  ...extra,
});

describe('acquireLock', () => {
  it('faz o segundo esperar o primeiro soltar', async () => {
    const o = options();
    const first = await acquireLock(o);
    let entered = false;
    const second = acquireLock(o).then((lock) => ((entered = true), lock));
    await new Promise((done) => setTimeout(done, 100));
    expect(entered).toBe(false);
    await first.release();
    const lock = await second;
    expect(lock.waitedMs).toBeGreaterThanOrEqual(90);
    await lock.release();
  });

  it('falha, dizendo quem segura a vaga, quando a fila estoura', async () => {
    const o = options({ timeoutMs: 100 });
    const first = await acquireLock(o);
    await expect(acquireLock(o)).rejects.toThrow(`pid ${process.pid}`);
    await first.release();
  });

  it('aceita tantas execuções quantas forem as vagas', async () => {
    const o = options({ slots: 2, timeoutMs: 100 });
    const locks = [await acquireLock(o), await acquireLock(o)];
    await expect(acquireLock(o)).rejects.toThrow('estourou');
    await Promise.all(locks.map((lock) => lock.release()));
  });

  it('é liberada quando o processo dono morre sem soltar', async () => {
    const o = options();
    const module = pathToFileURL(join(import.meta.dirname, 'machine-lock.mjs')).href;
    const code = `const { acquireLock } = await import(${JSON.stringify(module)});
      await acquireLock({ name: ${JSON.stringify(o.name)} }); console.log('pronto');`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await once(child.stdout, 'data');
    await expect(acquireLock({ ...o, timeoutMs: 100 })).rejects.toThrow('estourou');
    const exited = once(child, 'exit');
    child.kill('SIGKILL');
    await exited;
    await (await acquireLock({ ...o, timeoutMs: 10_000 })).release();
  });
});
