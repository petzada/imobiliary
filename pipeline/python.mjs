// Ponto único para rodar o Python do pipeline: `node pipeline/python.mjs <argumentos do python>`.
// Ordem: PIPELINE_PYTHON → .venv deste checkout → .venv do checkout principal (worktrees).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';

const pipelineDir = import.meta.dirname;

function mainCheckoutRoot() {
  try {
    const gitDir = execFileSync(
      'git',
      ['-C', pipelineDir, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    return dirname(gitDir.trim());
  } catch {
    return dirname(pipelineDir);
  }
}

function resolvePython() {
  if (process.env.PIPELINE_PYTHON) return process.env.PIPELINE_PYTHON;
  const relative = process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python';
  const candidates = [pipelineDir, join(mainCheckoutRoot(), 'pipeline')].map((dir) =>
    join(dir, '.venv', relative),
  );
  const found = candidates.find((path) => existsSync(path));
  if (found) return found;
  throw new Error(
    `Python do pipeline não encontrado. Crie o ambiente (pipeline/README.md) ou defina PIPELINE_PYTHON.\nProcurado em:\n${candidates.join('\n')}`,
  );
}

const env = {
  ...process.env,
  PYTHONUTF8: '1',
  PYTHONUNBUFFERED: '1',
  PYTHONPATH: [pipelineDir, process.env.PYTHONPATH].filter(Boolean).join(delimiter),
};
const result = spawnSync(resolvePython(), process.argv.slice(2), { stdio: 'inherit', env });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
