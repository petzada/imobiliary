// Convidar e remover mexem na mesma equipe: uma mudança por vez em cada organização.
import type { Transaction } from '@imobiliary/db';
import { sql } from 'drizzle-orm';

export const travarEquipe = (tx: Transaction, orgId: string) =>
  tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`equipe:${orgId}`}, 0))`);
