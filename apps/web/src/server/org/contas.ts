// Criar organização, trocar a selecionada e montar o contexto do painel. São as únicas
// operações que olham além da organização do contexto. Sem APIs do Worker.
import { membership, organization, withOrg, type Database } from '@imobiliary/db';
import { ApiException, parseInput } from '@imobiliary/shared/contracts';
import { and, eq, sql } from 'drizzle-orm';

import type { Auth } from '../auth/auth';
import { exigirSessao, lerSessao, type Sessao } from '../auth/sessao';
import { conferirVinculo, type Ambiente } from './acesso';
import { NovaOrganizacao, TrocaDeOrganizacao } from './entradas';
import { slugAleatorio, slugificar, variacoes } from './slug';
import { organizacoesDoUsuario, type OrganizacaoDoUsuario } from './vinculos';

export interface AmbienteDeContas {
  auth: Auth;
  /** Login do papel `imobiliary_auth`: contas, organizações e vínculos. */
  authDb: Database;
  headers: Headers;
}

export interface ContextoDoPainel {
  sessao: Sessao;
  organizacoes: OrganizacaoDoUsuario[];
  atual: OrganizacaoDoUsuario | null;
}

const selecionar = (auth: Auth, headers: Headers, organizationId: string) =>
  auth.api.setActiveOrganization({ headers, body: { organizationId } });

/**
 * Para a guarda das telas. Ao abrir uma página sem seleção válida (vínculo removido, por
 * exemplo), seleciona a organização mais antiga; as server functions nunca trocam sozinhas.
 */
export async function contextoDoPainel({
  auth,
  authDb,
  headers,
}: AmbienteDeContas): Promise<ContextoDoPainel | null> {
  const sessao = await lerSessao(auth, headers);
  if (!sessao) return null;
  // Admin da plataforma sem 2FA não usa nada até ativar (RNF-23).
  if (sessao.adminPlataforma && !sessao.doisFatores) {
    return { sessao, organizacoes: [], atual: null };
  }
  const organizacoes = await organizacoesDoUsuario(authDb, sessao.userId);
  let atual = organizacoes.find((o) => o.id === sessao.organizacaoId);
  if (!atual && organizacoes[0]) {
    atual = organizacoes[0];
    await selecionar(auth, headers, atual.id);
  }
  return {
    sessao: { ...sessao, organizacaoId: atual?.id ?? null },
    organizacoes,
    atual: atual ?? null,
  };
}

/** `orgId` vem do navegador: só vale depois de conferido o vínculo de quem está na sessão. */
export async function trocarOrganizacao({ auth, db, headers }: Ambiente, data: unknown) {
  const { userId } = await exigirSessao(auth, headers);
  const { orgId } = parseInput(TrocaDeOrganizacao, data);
  await withOrg(db, { orgId, userId }, (tx) => conferirVinculo(tx, { orgId, userId }, 'membro'));
  await selecionar(auth, headers, orgId);
  return { orgId };
}

/**
 * Conta nova: organização em validação, quem criou como dono e já selecionada. Cada pessoa é
 * dona de no máximo uma conta de cada tipo, o que também limita a reserva de endereços.
 */
export async function criarOrganizacao({ auth, authDb, headers }: AmbienteDeContas, data: unknown) {
  const { userId } = await exigirSessao(auth, headers);
  const { tipo, nome, creciNumero, creciUf } = parseInput(NovaOrganizacao, data);

  const orgId = await authDb.transaction(async (tx) => {
    // Dois cliques ao mesmo tempo não criam duas contas.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`org:${userId}`}, 0))`);
    const [mesmoTipo] = await tx
      .select({ id: organization.id })
      .from(membership)
      .innerJoin(organization, eq(organization.id, membership.orgId))
      .where(
        and(
          eq(membership.userId, userId),
          eq(membership.papel, 'owner'),
          eq(organization.tipo, tipo),
        ),
      );
    if (mesmoTipo) throw new ApiException('conflito', 'Você já tem uma conta deste tipo');

    const base = slugificar(nome);
    for (const slug of [...variacoes(base), slugAleatorio(base)]) {
      const [nova] = await tx
        .insert(organization)
        .values({
          tipo,
          nome,
          nomeVitrine: nome,
          slug,
          creciNumero,
          creciUf,
          creciTipo: tipo === 'imobiliaria' ? 'J' : 'F',
        })
        .onConflictDoNothing({ target: organization.slug })
        .returning({ id: organization.id });
      if (!nova) continue;
      await tx.insert(membership).values({ orgId: nova.id, userId, papel: 'owner' });
      return nova.id;
    }
    throw new ApiException('slug_indisponivel');
  });

  await selecionar(auth, headers, orgId);
  return { orgId };
}
