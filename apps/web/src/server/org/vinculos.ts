// Organizações de uma pessoa. A consulta cruza organizações, então só roda no login do Better
// Auth (`imobiliary_auth`): o da aplicação enxerga apenas a organização do contexto (RLS).
import { membership, organization, type Database } from '@imobiliary/db';
import type { AccountStatus, OrgType } from '@imobiliary/shared/contracts';
import { and, asc, eq, inArray } from 'drizzle-orm';

import { PAPEIS_ATIVOS, type Papel } from './papeis';

export interface OrganizacaoDoUsuario {
  id: string;
  /** Nome da vitrine. */
  nome: string;
  tipo: OrgType;
  papel: Papel;
  statusConta: AccountStatus;
}

/** Só vínculos ativos com papel do MVP, do mais antigo ao mais novo. */
export async function organizacoesDoUsuario(
  authDb: Database,
  userId: string,
): Promise<OrganizacaoDoUsuario[]> {
  const linhas = await authDb
    .select({
      id: organization.id,
      nome: organization.nome,
      nomeVitrine: organization.nomeVitrine,
      tipo: organization.tipo,
      papel: membership.papel,
      statusConta: organization.statusConta,
    })
    .from(membership)
    .innerJoin(organization, eq(organization.id, membership.orgId))
    .where(
      and(
        eq(membership.userId, userId),
        eq(membership.ativo, true),
        inArray(membership.papel, [...PAPEIS_ATIVOS]),
      ),
    )
    .orderBy(asc(membership.criadoEm), asc(membership.id));
  return linhas.map(({ nomeVitrine, papel, ...org }) => ({
    ...org,
    nome: nomeVitrine ?? org.nome,
    papel: papel as Papel,
  }));
}
