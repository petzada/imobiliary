// Coordenada exata liberada após contato registrado (D3, RF-53). Quem grava o lead e o
// `location_unlock` é o fluxo de desbloqueio (E11-03), com `withOrg`.
import type { GeoPoint } from '@imobiliary/shared/contracts';
import { sql } from 'drizzle-orm';
import type { Transaction } from './access';

/**
 * `null` sem registro de desbloqueio deste imóvel para esta sessão (hash do token), para outra
 * organização ou para imóvel sem contato aberto.
 */
export async function unlockedLocation(
  tx: Transaction,
  listingId: string,
  sessionHash: string,
): Promise<GeoPoint | null> {
  const { rows } = await tx.execute<{ lat: number; lon: number }>(
    sql`SELECT lat, lon FROM vitrine.localizacao_desbloqueada(${listingId}, ${sessionHash})`,
  );
  return rows[0] ? { lat: rows[0].lat, lon: rows[0].lon } : null;
}
