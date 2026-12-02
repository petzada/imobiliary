// Invalidação do cache de edge da vitrine por marca (E07-09, PRD §10.3).
import { log } from '@imobiliary/observability';
import { VITRINE_CACHE_TTL_S, vitrinePurgeMarker } from '@imobiliary/shared/vitrine-cache';

export interface VitrinePurger {
  /** Lançar erro pede a reentrega da mensagem. */
  purge(tags: readonly string[]): Promise<void>;
}

/** Segredos do deploy (`wrangler secret put`): token só com a permissão de purge da zona. */
export interface PurgeEnv {
  CF_PURGE_ZONE_ID?: string;
  CF_PURGE_TOKEN?: string;
}

interface Zone {
  zoneId: string;
  token: string;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
}

/** Deploy: purge por marca na zona. Vale em todos os data centers, inclusive para a Cache API. */
export function zonePurger({ zoneId, token, fetch: send }: Zone): VitrinePurger {
  const request = send ?? ((url: string, init: RequestInit) => fetch(url, init));
  return {
    async purge(tags) {
      const url = `https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`;
      const response = await request(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ tags }),
      });
      const result = await response.json<{ success?: boolean }>().catch(() => null);
      // A mensagem leva só o status: nada do pedido, que tem o token.
      if (!response.ok || !result?.success) {
        throw new Error(`Purge do cache recusado (status ${response.status})`);
      }
    },
  };
}

/**
 * Execução local (ADR 0002), sem zona: grava na Cache API um marcador por marca, que o app
 * confere a cada acerto. Só alcança o app que divide o cache com este Worker.
 */
export function cacheApiPurger(cache: Pick<Cache, 'put'>, now = Date.now): VitrinePurger {
  return {
    async purge(tags) {
      // Vive mais que qualquer entrada gravada antes dele.
      const headers = { 'cache-control': `public, max-age=${2 * VITRINE_CACHE_TTL_S}` };
      await Promise.all(
        tags.map((tag) =>
          cache.put(vitrinePurgeMarker(tag), new Response(String(now()), { headers })),
        ),
      );
    },
  };
}

export function purgerFor(env: Env): VitrinePurger {
  const { CF_PURGE_ZONE_ID: zoneId, CF_PURGE_TOKEN: token } = env as Env & PurgeEnv;
  if (zoneId && token) return zonePurger({ zoneId, token });
  if (zoneId || token) throw new Error('CF_PURGE_ZONE_ID e CF_PURGE_TOKEN andam juntos');
  log.info({ outcome: 'vitrine-purge-local' });
  return cacheApiPurger(caches.default);
}
