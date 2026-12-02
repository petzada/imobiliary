/// <reference types="node" />
// Banco temporário para testes de integração. Cada banco tem nome único, então vários
// agentes e pacotes podem rodar em paralelo no mesmo servidor.
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Client, Pool } from 'pg';
import { createDatabase, type Database } from '../client';
import { directConnectionString } from '../env';
import { generatePassword, loginUrl, saveLogin, type LoginKind } from '../logins';
import { migrateUp } from '../migrator';
import { testDatabaseUrl } from './url';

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

export function openTestDatabase(url: string, max = 4): TestDatabaseHandle {
  const pool = new Pool({ connectionString: url, max });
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
  const base = directConnectionString(await testDatabaseUrl());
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

async function asOwner<T>(run: (client: Client) => Promise<T>) {
  const client = new Client({
    connectionString: directConnectionString(await testDatabaseUrl()),
    connectionTimeoutMillis: 30_000,
  });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/**
 * Conexão com um login temporário de um papel: é assim que se prova o RLS (o dono do banco o
 * ignora). `pooled` usa o endereço do servidor de teste como está: no Neon, o pooler em modo
 * transação; o banco local não tem pooler. `close()` apaga o login.
 */
export async function connectAs(
  databaseUrl: string,
  kind: LoginKind,
  { pooled = false, max = 4 } = {},
): Promise<TestDatabaseHandle & { role: string }> {
  const role = `imobiliary_test_${kind}_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;
  const password = generatePassword();
  // Se a execução morrer, o login que sobrar vence sozinho.
  const validUntil = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await asOwner((client) => saveLogin(client, { name: role, kind, password, validUntil }));
  const target = new URL(databaseUrl);
  const server = new URL(pooled ? await testDatabaseUrl() : databaseUrl);
  server.pathname = target.pathname;
  if (server.searchParams.get('sslmode') === 'require') {
    server.searchParams.set('sslmode', 'verify-full');
  }
  const handle = openTestDatabase(loginUrl(server.toString(), role, password), max);
  return {
    ...handle,
    role,
    close: async () => {
      await handle.close();
      await asOwner((client) => client.query(`DROP ROLE IF EXISTS ${role}`));
    },
  };
}
