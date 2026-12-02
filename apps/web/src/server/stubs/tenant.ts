// Dois subdomínios de demonstração, para testar em dev sem banco semeado:
// http://marina-toledo.localhost:5173 e http://imoveis-exemplo.localhost:5173.
import '@tanstack/react-start/server-only';
import { DEMO_ORG_ID, demoOrg } from '@imobiliary/shared/stubs';
import { BASE_DOMAINS } from '../../tenant/host';
import type { HostDirectory, HostOrg } from '../tenant/directory';

const org = (orgId: string, slug: string): HostOrg => ({
  orgId,
  slug,
  statusConta: 'teste',
  creciValidado: true,
});

const demoOrgs = [org(DEMO_ORG_ID, demoOrg.slug), org('org-demo-2', 'imoveis-exemplo')];

/** Host de um dos subdomínios de demonstração acima. */
export const isDemoHost = (host: string): boolean =>
  demoOrgs.some(({ slug }) => BASE_DOMAINS.some((base) => host === `${slug}.${base}`));

/** O banco vale primeiro; sem a organização nele (ou sem banco), responde a demonstração. */
export function withDemoOrgs(directory: HostDirectory): HostDirectory {
  return {
    async resolve(host, baseDomain) {
      const demo = demoOrgs.find(({ slug }) => host === `${slug}.${baseDomain}`);
      try {
        return (await directory.resolve(host, baseDomain)) ?? demo ?? null;
      } catch (error) {
        if (demo) return demo;
        throw error;
      }
    },
  };
}
