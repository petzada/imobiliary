// `municipality_coverage` (RF-93) acompanha o `coverage.json`, que é a fonte da verdade.
import { municipalityCoverage, withJob, type Database } from '@imobiliary/db';
import type { CoverageManifest } from '@imobiliary/shared/contracts';
import { inArray, sql } from 'drizzle-orm';

export const UNPUBLISHED = 'Despublicado por rollback.';

/**
 * Grava os municípios do manifesto no ar. Os que estavam no manifesto anterior e saíram deste
 * ficam como `erro`. Pode ser repetido (comando `sincronizar`).
 */
export async function syncCoverage(
  db: Database,
  manifest: CoverageManifest,
  previous: CoverageManifest | null = null,
  now = new Date(),
) {
  const live = new Set(manifest.municipios.map((town) => town.codigoIbge));
  const gone = (previous?.municipios ?? [])
    .map((town) => town.codigoIbge)
    .filter((code) => !live.has(code));
  await withJob(db, 'global', async (tx) => {
    for (const town of manifest.municipios) {
      const row = {
        codigoIbge: town.codigoIbge,
        nome: town.nome,
        uf: town.uf,
        status: 'publicado' as const,
        versao: town.versao,
        erro: null,
        publicadoEm: now,
      };
      await tx
        .insert(municipalityCoverage)
        .values(row)
        .onConflictDoUpdate({
          target: municipalityCoverage.codigoIbge,
          set: {
            ...row,
            // A data só muda quando a versão muda.
            publicadoEm: sql`CASE WHEN ${municipalityCoverage.versao} IS NOT DISTINCT FROM excluded.versao
              AND ${municipalityCoverage.status} = 'publicado' THEN ${municipalityCoverage.publicadoEm}
              ELSE excluded.publicado_em END`,
            atualizadoEm: now,
          },
        });
    }
    if (gone.length) {
      await tx
        .update(municipalityCoverage)
        .set({
          status: 'erro',
          versao: null,
          publicadoEm: null,
          erro: UNPUBLISHED,
          atualizadoEm: now,
        })
        .where(inArray(municipalityCoverage.codigoIbge, gone));
    }
  });
  return { publicados: manifest.municipios.length, despublicados: gone.length };
}
