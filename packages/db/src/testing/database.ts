/// <reference types="node" />
// Banco temporário para testes de integração. Cada banco tem nome único, então vários
// agentes e pacotes podem rodar em paralelo no mesmo servidor.
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Client, Pool } from 'pg';
import { createDatabase, type Database } from '../client';
import { directConnectionString, resolveDatabaseUrl } from '../env';
import { migrateUp } from '../migrator';

export interface TestDatabaseHandle {
  url: string;
  pool: Pool;
  db: Database;
  close(): Promise<void>;
}

export interface TestDatabase extends TestDatabaseHandle {
  name: string;
  /** Fecha as conexões e apaga o banco. */
  drop(): Promise<void>;
}

export function openTestDatabase(url: string): TestDatabaseHandle {
  const pool = new Pool({ connectionString: url, max: 4 });
  // Conexão ociosa derrubada pelo servidor não pode derrubar o processo de teste.
  pool.on('error', () => undefined);
  return { url, pool, db: createDatabase(pool), close: () => pool.end() };
}

async function admin(connectionString: string, statement: string) {
  for (let attempt = 1; ; attempt++) {
    const client = new Client({ connectionString, connectionTimeoutMillis: 30_000 });
    try {
      await client.connect();
      await client.query(statement);
      return;
    } catch (error) {
      // 55006: modelo em uso por outra criação simultânea.
      if ((error as { code?: string }).code !== '55006' || attempt >= 5) throw error;
      await delay(500 * attempt);
    } finally {
      await client.end().catch(() => undefined);
    }
  }
}

export async function createTestDatabase({ migrate = true } = {}): Promise<TestDatabase> {
  const base = directConnectionString(resolveDatabaseUrl());
  const name = `imobiliary_test_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;
  await admin(base, `CREATE DATABASE ${name}`);
  const drop = () => admin(base, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  const target = new URL(base);
  target.pathname = `/${name}`;
  const url = target.toString();
  try {
    if (migrate) await migrateUp(url);
  } catch (error) {
    await drop();
    throw error;
  }
  const handle = openTestDatabase(url);
  return {
    ...handle,
    name,
    drop: async () => {
      await handle.close();
      await drop();
    },
  };
}
