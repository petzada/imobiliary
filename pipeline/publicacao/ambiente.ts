// Onde ficam o cache do pipeline e o login de jobs na execução local.
import { join, resolve } from 'node:path';
import { mainRepositoryRoot, workspaceRoot } from '@imobiliary/db/env';

export function pipelineCache(env: Record<string, string | undefined> = process.env) {
  const caller = env.INIT_CWD ?? process.cwd();
  if (env.PIPELINE_CACHE) return resolve(caller, env.PIPELINE_CACHE);
  return join(mainRepositoryRoot(workspaceRoot) ?? workspaceRoot, 'pipeline', '.cache');
}
