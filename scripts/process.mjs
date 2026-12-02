// Processos filhos no Windows e no resto: encerrar a árvore inteira (turbo, wrangler e workerd
// abrem netos que sobreviveriam ao pai).
import { execFileSync, spawn } from 'node:child_process';

const posix = process.platform !== 'win32';

export function killTree(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (posix) process.kill(-child.pid, 'SIGKILL');
    else execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {
    // Já tinha terminado.
  }
}

/** `spawn` num grupo próprio (fora do Windows), para o `killTree` alcançar os netos. */
export const spawnTree = (command, args, options) =>
  spawn(command, args, { detached: posix, ...options });

/**
 * Roda um script do Node até o fim e devolve o código de saída. Interrompido, dá um tempo para
 * o filho limpar o que criou, encerra a árvore e rejeita: nenhum passo seguinte roda.
 */
export function runNode(args, { graceMs = 15_000, ...options } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnTree(process.execPath, args, { stdio: 'inherit', ...options });
    let interrupted;
    let timer;
    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
    const stop = (signal) => {
      interrupted = signal;
      // No Windows o filho está no mesmo console e já recebeu o Ctrl+C.
      if (posix) process.kill(-child.pid, signal);
      timer ??= setTimeout(() => killTree(child), graceMs);
    };
    signals.forEach((signal) => process.on(signal, stop));
    const done = (finish) => {
      clearTimeout(timer);
      signals.forEach((signal) => process.off(signal, stop));
      finish();
    };
    child.on('error', (error) => done(() => reject(error)));
    child.on('exit', (code) =>
      done(() =>
        interrupted ? reject(new Error(`Interrompido (${interrupted}).`)) : resolve(code ?? 1),
      ),
    );
  });
}
