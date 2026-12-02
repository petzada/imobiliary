// Trava da máquina, compartilhada por todas as worktrees: um servidor num endereço fixo.
// O sistema solta o endereço quando o processo morre, então não sobra trava velha.
import { createHash } from 'node:crypto';
import { createConnection, createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

function address(name, slot) {
  if (process.platform === 'win32') return { path: `\\\\.\\pipe\\${name}-${slot}` };
  const port = 40000 + (createHash('sha256').update(name).digest().readUInt16BE(0) % 9000);
  return { host: '127.0.0.1', port: port + slot };
}

/** Devolve o servidor que segura a vaga, ou `null` se ela está ocupada. */
function tryHold(where, info) {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => {
      socket.on('error', () => undefined);
      socket.end(JSON.stringify(info));
    });
    server.once('error', (error) => (error.code === 'EADDRINUSE' ? resolve(null) : reject(error)));
    server.listen(where, () => resolve(server));
  });
}

function readHolder(where) {
  return new Promise((resolve) => {
    let text = '';
    const socket = createConnection(where);
    const done = () => {
      socket.destroy();
      try {
        resolve(JSON.parse(text));
      } catch {
        resolve(null);
      }
    };
    socket.setTimeout(1000, done);
    socket.on('data', (chunk) => (text += chunk));
    socket.on('end', done);
    socket.on('error', done);
  });
}

const describeHolder = (holder) =>
  holder ? `${holder.dir} (pid ${holder.pid}, desde ${holder.since})` : 'processo desconhecido';

/**
 * Espera uma das `slots` vagas. Estourado o `timeoutMs`, falha: nunca segue sem a vaga.
 * Devolve `release()` e quanto tempo ficou na fila.
 */
export async function acquireLock({
  name = 'imobiliary-verify',
  slots = 1,
  timeoutMs = 60 * 60_000,
  pollMs = 2000,
  log = console.log,
} = {}) {
  const start = Date.now();
  const info = {
    pid: process.pid,
    dir: process.cwd(),
    since: new Date().toLocaleTimeString('pt-BR'),
  };
  let nextNotice = 0;
  for (;;) {
    for (let slot = 0; slot < slots; slot++) {
      const server = await tryHold(address(name, slot), info);
      if (server) {
        return {
          waitedMs: Date.now() - start,
          release: () => new Promise((resolve) => server.close(() => resolve())),
        };
      }
    }
    const waited = Date.now() - start;
    const holder = describeHolder(await readHolder(address(name, 0)));
    if (waited >= timeoutMs)
      throw new Error(
        `Fila do verify estourou ${Math.round(timeoutMs / 1000)} s. Vaga com ${holder}.`,
      );
    if (waited >= nextNotice) {
      log(`Aguardando a vez (${Math.round(waited / 1000)} s): verify em andamento em ${holder}.`);
      nextNotice = waited + 60_000;
    }
    await delay(pollMs);
  }
}
