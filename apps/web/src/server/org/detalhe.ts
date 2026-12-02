// `org.get`: a organização selecionada. As consultas não filtram por organização de propósito:
// quem isola é o RLS da transação (E02-02).
import {
  BASE_DOMAIN,
  invitation,
  membership,
  organization,
  supportGrant,
  user,
} from '@imobiliary/db';
import { ApiException, type FnOutput } from '@imobiliary/shared/contracts';
import { and, asc, desc, eq, gt, isNull } from 'drizzle-orm';

import type { ContextoMembro } from './acesso';
import { ehGestor } from './papeis';

/** Chave do R2 ainda sem URL pública (E09-04); só endereço pronto (foto do Google) aparece. */
const urlPronta = (valor: string | null) => (valor?.startsWith('https://') ? valor : null);

export function detalharOrganizacao({
  noBanco,
  papel,
}: ContextoMembro): Promise<FnOutput<'org.get'>> {
  const gestor = ehGestor(papel);
  return noBanco(async (tx) => {
    const [org] = await tx.select().from(organization);
    if (!org) throw new ApiException('nao_encontrado');
    if (!org.creciNumero || !org.creciUf || !org.creciTipo) {
      throw new ApiException('conflito', 'Informe o CRECI da organização');
    }
    const membros = await tx
      .select({ vinculo: membership, nome: user.nome, email: user.email, avatar: user.avatar })
      .from(membership)
      .innerJoin(user, eq(user.id, membership.userId))
      .orderBy(asc(membership.criadoEm), asc(membership.id));
    // Convites e suporte são de quem administra a conta.
    const convites = gestor
      ? await tx
          .select()
          .from(invitation)
          .where(eq(invitation.status, 'pending'))
          .orderBy(asc(invitation.criadoEm))
      : [];
    const [suporte] = gestor
      ? await tx
          .select()
          .from(supportGrant)
          .where(and(isNull(supportGrant.revogadoEm), gt(supportGrant.expiraEm, new Date())))
          .orderBy(desc(supportGrant.expiraEm))
          .limit(1)
      : [];
    return {
      organizacao: {
        ...org,
        nomeVitrine: org.nomeVitrine ?? org.nome.slice(0, 80),
        creci: { numero: org.creciNumero, uf: org.creciUf as never, tipo: org.creciTipo },
        creciValidadoEm: org.creciValidadoEm?.toISOString() ?? null,
      },
      logoUrl: urlPronta(org.logo),
      vitrineUrl: `https://${org.slug}.${BASE_DOMAIN}`,
      membros: membros.map(({ vinculo, nome, email, avatar }) => ({
        vinculo,
        nome,
        email,
        avatarUrl: urlPronta(avatar),
      })),
      convites: convites.map((c) => ({
        id: c.id,
        email: c.email,
        papel: c.papel,
        status: c.status,
        expiraEm: c.expiraEm.toISOString(),
      })),
      suporte: suporte
        ? {
            concedidoEm: suporte.criadoEm.toISOString(),
            expiraEm: suporte.expiraEm.toISOString(),
            revogadoEm: null,
          }
        : null,
    };
  });
}
