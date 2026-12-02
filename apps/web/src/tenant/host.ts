// O que um `Host` pede (PRD §10.3). Puro: o servidor e o roteador no navegador usam o mesmo.

/** Domínios sob os quais ficam as vitrines `{slug}.<base>` (D16); `localhost` é o de dev. */
export const BASE_DOMAINS = ['imobiliary.com.br', 'localhost'] as const;

const LOOPBACK: readonly string[] = ['127.0.0.1', '[::1]'];
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const HOSTNAME = /^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/;

export type HostTarget =
  /** Domínio raiz: site de vendas. */
  | { tipo: 'site'; host: string }
  | { tipo: 'subdominio'; host: string; slug: string; dominioBase: string }
  /** Candidato a domínio próprio (tabela `domain`). */
  | { tipo: 'dominio'; host: string }
  | { tipo: 'invalido' };

/** Minúsculas, sem porta nem ponto final. `null` se não tiver forma de host. */
export function normalizeHost(value: string): string | null {
  const match = /^(\[[0-9a-f:.]+\]|[^\s/\\?#@:[\]]+?)\.?(?::\d{1,5})?$/i.exec(value);
  return match?.[1]?.toLowerCase() ?? null;
}

export function classifyHost(value: string): HostTarget {
  const host = normalizeHost(value);
  if (!host) return { tipo: 'invalido' };
  // IP local e o endereço de preview do Worker (E01-02), que não tem subdomínios.
  if (LOOPBACK.includes(host) || host.endsWith('.workers.dev')) return { tipo: 'site', host };
  for (const dominioBase of BASE_DOMAINS) {
    if (host === dominioBase || host === `www.${dominioBase}`) return { tipo: 'site', host };
    if (!host.endsWith(`.${dominioBase}`)) continue;
    const slug = host.slice(0, -dominioBase.length - 1);
    return SLUG.test(slug) ? { tipo: 'subdominio', host, slug, dominioBase } : { tipo: 'invalido' };
  }
  return HOSTNAME.test(host) ? { tipo: 'dominio', host } : { tipo: 'invalido' };
}

export function isVitrineHost(value: string): boolean {
  const { tipo } = classifyHost(value);
  return tipo === 'subdominio' || tipo === 'dominio';
}
