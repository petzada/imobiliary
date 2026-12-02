// Ligação do admin com o Worker (E16): o login `imobiliary_admin` (docs/db.md), por onde nada sai
// sem registro em `audit_log` (`withAdmin`/`withSupport`).
import '@tanstack/react-start/server-only';
import { createDatabase, type Database } from '@imobiliary/db';
import { hashIp } from '@imobiliary/shared/consent';
import { getRequest } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { Pool } from 'pg';

export async function comBancoAdmin<T>(usar: (db: Database) => Promise<T>): Promise<T> {
  const { HYPERDRIVE_ADMIN } = env as unknown as { HYPERDRIVE_ADMIN: { connectionString: string } };
  const pool = new Pool({ connectionString: HYPERDRIVE_ADMIN.connectionString, max: 2 });
  pool.on('error', () => undefined);
  try {
    return await usar(createDatabase(pool));
  } finally {
    await pool.end();
  }
}

/** `ip_hash` da auditoria. Sem o segredo `IP_HASH_SALT`, o registro fica sem ele (nunca o IP). */
export async function ipDoPedido(): Promise<string | undefined> {
  const { IP_HASH_SALT } = env as unknown as { IP_HASH_SALT?: string };
  const ip = getRequest().headers.get('cf-connecting-ip');
  return (await hashIp(ip, IP_HASH_SALT).catch(() => null)) ?? undefined;
}
