import { drizzle, type NodePgClient, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;

/** Recebe um `Pool` ou `Client` do `pg`. Consultas do produto rodam em `./access` (RLS). */
export function createDatabase(client: NodePgClient): Database {
  return drizzle(client, { schema });
}
