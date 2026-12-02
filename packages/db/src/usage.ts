// Eventos de uso da vitrine em `usage_daily` (E07-10, RF-62, RNF-72): só total por organização,
// imóvel, dia e evento. Nada identifica o visitante. Rode dentro de `withOrg`.
import type { ListingStats, UsageEventType } from '@imobiliary/shared/contracts';
import { and, inArray, type SQL, sql } from 'drizzle-orm';
import type { Transaction } from './access';
import { usageDaily } from './schema';

/** Teto de cada contador por dia (imóvel e evento): limita quanto um abuso infla os números. */
export const USAGE_DAILY_CEILING = 50_000;

/** O dia dos agregados é o civil de São Paulo, não o do servidor. */
const today = sql`(now() AT TIME ZONE 'America/Sao_Paulo')::date`;
/** Hoje e os 29 dias anteriores (RF-62). */
const last30Days = sql`${usageDaily.dia} > ${today} - 30`;

export interface UsageCount {
  evento: UsageEventType;
  /** Ignorado em `vitrine_view`, que é da organização. */
  listingId?: string | null;
}

/**
 * Soma 1 ao contador do dia. `false` = não contou: o imóvel não está nesta vitrine, a vitrine não
 * está no ar ou o contador chegou ao teto.
 */
export async function recordUsage(
  tx: Transaction,
  { evento, listingId }: UsageCount,
  ceiling = USAGE_DAILY_CEILING,
): Promise<boolean> {
  const listing = evento === 'vitrine_view' ? null : (listingId ?? null);
  // Mesma regra de visibilidade da view pública (migração 0003).
  const visible = listing
    ? sql`EXISTS (SELECT 1 FROM vitrine.listing_public WHERE id = ${listing})`
    : sql`EXISTS (SELECT 1 FROM organization WHERE id = app.org_id()
        AND creci_validado_em IS NOT NULL AND status_conta IN ('teste', 'ativa', 'inadimplente'))`;
  const { rows } = await tx.execute(sql`
    INSERT INTO usage_daily AS u (org_id, listing_id, dia, evento, total)
    SELECT app.org_id(), ${listing}::text, ${today}, ${evento}::evento_uso, 1 WHERE ${visible}
    ON CONFLICT (org_id, listing_id, dia, evento)
      DO UPDATE SET total = u.total + 1 WHERE u.total < ${ceiling}
    RETURNING 1`);
  return rows.length > 0;
}

const sum = (evento: UsageEventType): SQL<number> =>
  sql<number>`coalesce(sum(${usageDaily.total}) FILTER (WHERE ${usageDaily.evento} = ${evento}), 0)::int`;

const listingColumns = { fichas30d: sum('listing_open'), contatos30d: sum('contact_click') };

export type ListingUsage = Pick<ListingStats, 'fichas30d' | 'contatos30d'>;
export type OrgUsage = ListingUsage & { vitrine30d: number };

/** Início do painel (E10-08): a organização inteira nos últimos 30 dias. */
export async function usageSummary(tx: Transaction): Promise<OrgUsage> {
  const [row] = await tx
    .select({ vitrine30d: sum('vitrine_view'), ...listingColumns })
    .from(usageDaily)
    .where(last30Days);
  return row!;
}

/** Por imóvel (E10-08), numa consulta. Todo id pedido volta, com zero se não houve evento. */
export async function usageByListing(
  tx: Transaction,
  listingIds: readonly string[],
): Promise<Map<string, ListingUsage>> {
  const result = new Map<string, ListingUsage>(
    listingIds.map((id) => [id, { fichas30d: 0, contatos30d: 0 }]),
  );
  if (!result.size) return result;
  const rows = await tx
    .select({ listingId: usageDaily.listingId, ...listingColumns })
    .from(usageDaily)
    .where(and(inArray(usageDaily.listingId, [...result.keys()]), last30Days))
    .groupBy(usageDaily.listingId);
  for (const { listingId, ...totals } of rows) result.set(listingId!, totals);
  return result;
}
