/// <reference types="node" />
// Em que servidor os testes rodam (ADR 0004): `TEST_DATABASE_URL` explícita, senão o PostgreSQL
// local, senão a `DATABASE_URL` (Neon). O `verify` importa este arquivo direto no Node.
import { readLocalVar, resolveDatabaseUrl, workspaceRoot, type ResolveOptions } from '../env';
import { ensureLocalServer } from './local';

export interface TestServer {
  /** Conexão do dono; cada execução cria os próprios bancos ao lado. */
  url: string;
  source: 'TEST_DATABASE_URL' | 'local' | 'DATABASE_URL';
}

export async function resolveTestDatabase({
  env = process.env,
  root = workspaceRoot,
  local = ensureLocalServer,
}: ResolveOptions & { local?: typeof ensureLocalServer } = {}): Promise<TestServer> {
  const explicit = readLocalVar('TEST_DATABASE_URL', { env, root });
  if (explicit) return { url: explicit, source: 'TEST_DATABASE_URL' };
  const server = await local(env);
  if (server) return { url: server, source: 'local' };
  return { url: resolveDatabaseUrl({ env, root }), source: 'DATABASE_URL' };
}

let current: Promise<TestServer> | undefined;

/** O mesmo servidor do começo ao fim do processo. */
export async function testDatabaseUrl() {
  current ??= resolveTestDatabase();
  return (await current).url;
}

/** Para mensagens: nunca a conexão, que tem a senha. */
export const describeTestServer = ({ url, source }: TestServer) =>
  `banco de teste: ${source} (${new URL(url).host})`;
