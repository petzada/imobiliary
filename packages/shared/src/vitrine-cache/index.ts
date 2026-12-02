// Cache de edge da vitrine (E07-09): o que o app grava e os jobs invalidam. Só nomes e prazos.

/**
 * Prazo no edge. A invalidação normal é o purge; o prazo limita o atraso quando ele falha e nas
 * mudanças sem evento (estado da conta, perfil, fim dos 30 dias de vendido).
 */
export const VITRINE_CACHE_TTL_S = 60;

/** Marca de toda resposta de vitrine. */
export const VITRINE_TAG = 'vitrine';
export const vitrineOrgTag = (orgId: string): string => `org-${orgId}`;

/**
 * Sem a API de zona (execução local), o purge grava aqui, na Cache API, o instante em
 * milissegundos; o app ignora o que leu do banco até esse instante.
 */
export const vitrinePurgeMarker = (tag: string): string =>
  `https://cache.imobiliary.invalid/purge/${tag}`;
