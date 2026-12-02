// De uma requisição ao contexto de organização, sem framework.
import { BASE_DOMAINS, classifyHost } from '../../tenant/host';
import type { HostDirectory, HostOrg } from './directory';

export interface TenantContext {
  /** Organização do host; `null` no site de vendas (domínio raiz). */
  org: HostOrg | null;
  /** Host normalizado, sem porta. */
  host: string;
  /** Chave para o cache no edge (§10.3): o host sempre entra. */
  cacheKey: string;
}

export type TenantResult =
  | { status: 'ok'; context: TenantContext }
  | { status: 'desconhecido' }
  | { status: 'indisponivel'; error: unknown };

export const cacheKey = (url: URL, host: string): string =>
  `https://${host}${url.pathname}${url.search}`;

export async function resolveTenant(
  request: Request,
  directory: HostDirectory,
): Promise<TenantResult> {
  const url = new URL(request.url);
  const target = classifyHost(request.headers.get('host') ?? url.host);
  if (target.tipo === 'invalido') return { status: 'desconhecido' };
  const found = (org: HostOrg | null): TenantResult => ({
    status: 'ok',
    context: { org, host: target.host, cacheKey: cacheKey(url, target.host) },
  });
  if (target.tipo === 'site') return found(null);
  const baseDomain = target.tipo === 'subdominio' ? target.dominioBase : BASE_DOMAINS[0];
  try {
    const org = await directory.resolve(target.host, baseDomain);
    return org ? found(org) : { status: 'desconhecido' };
  } catch (error) {
    // Falha do banco não é "não existe": 404 aqui tiraria a vitrine do índice dos buscadores.
    return { status: 'indisponivel', error };
  }
}
