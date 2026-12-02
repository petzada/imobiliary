// "Ainda está disponível?" (RF-45): a confirmação pelo painel e pelo link de um clique. Sem APIs
// do Worker: os testes rodam este mesmo código.
import { listing, membership, withOrg, type Database } from '@imobiliary/db';
import { ApiException, type FnOutput, type FnParsed } from '@imobiliary/shared/contracts';
import { ehConfirmavel, lerDisponibilidade } from '@imobiliary/shared/lifecycle';
import { and, eq } from 'drizzle-orm';

import type { ContextoMembro } from '../org/acesso';
import { ehPapelAtivo } from '../org/papeis';
import { podeEditar, travar } from './carteira';

const confirmacao = (agora: Date) => ({ confirmadoEm: agora, alertaDisponibilidadeEm: null });

export function confirmarDisponibilidade(
  { noBanco, ...quem }: ContextoMembro,
  { listingId }: FnParsed<'listings.confirmAvailable'>,
  agora = new Date(),
): Promise<FnOutput<'listings.confirmAvailable'>> {
  return noBanco(async (tx) => {
    const [linha] = await travar(tx, quem, [listingId]);
    if (!linha || linha.excluidoEm || !ehConfirmavel(linha.status)) {
      throw new ApiException('conflito', 'Só anúncio no ar pode ser confirmado');
    }
    await tx.update(listing).set(confirmacao(agora)).where(eq(listing.id, listingId));
    return { confirmadoEm: agora.toISOString() };
  });
}

export type SituacaoDoLink =
  'pendente' | 'confirmado' | 'pausado' | 'fora_do_ar' | 'expirado' | 'invalido';

export interface RespostaDoLink {
  situacao: SituacaoDoLink;
  imovel?: { codigo: string; titulo: string | null };
  /** Só quando esta chamada gravou: é o que pede o `listing.changed`. */
  mudou?: { orgId: string; listingId: string };
}

/**
 * Abrir o link só consulta (a prévia do WhatsApp ou do e-mail também abre); grava apenas com
 * `confirmar`. A organização vem do token assinado por nós. Vale uma confirmação: depois de
 * qualquer outra posterior à emissão, o link não grava mais.
 */
export async function usarLink(
  db: Database,
  segredo: string,
  token: string,
  { confirmar = false, agora = new Date() } = {},
): Promise<RespostaDoLink> {
  const leitura = await lerDisponibilidade(segredo, token, agora);
  if (!leitura.ok) return { situacao: leitura.motivo };
  const { orgId, listingId, userId, emitidoEm } = leitura.link;

  return withOrg(db, { orgId, userId }, async (tx): Promise<RespostaDoLink> => {
    const consulta = tx
      .select({
        codigo: listing.codigo,
        titulo: listing.titulo,
        status: listing.status,
        responsavelId: listing.responsavelId,
        confirmadoEm: listing.confirmadoEm,
        excluidoEm: listing.excluidoEm,
        papel: membership.papel,
        ativo: membership.ativo,
      })
      .from(listing)
      .innerJoin(
        membership,
        and(eq(membership.orgId, listing.orgId), eq(membership.userId, userId)),
      )
      .where(eq(listing.id, listingId));
    const [linha] = await (confirmar ? consulta.for('update', { of: listing }) : consulta);
    // Quem saiu da equipe ou deixou de cuidar do imóvel perde o link.
    if (
      !linha?.ativo ||
      !ehPapelAtivo(linha.papel) ||
      !podeEditar({ papel: linha.papel, userId }, linha.responsavelId)
    ) {
      return { situacao: 'invalido' };
    }
    const imovel = { codigo: linha.codigo, titulo: linha.titulo };
    if (linha.excluidoEm || !ehConfirmavel(linha.status)) {
      const pausado = linha.status === 'pausado' && !linha.excluidoEm;
      return { situacao: pausado ? 'pausado' : 'fora_do_ar', imovel };
    }
    if (linha.confirmadoEm && linha.confirmadoEm >= emitidoEm) {
      return { situacao: 'confirmado', imovel };
    }
    if (!confirmar) return { situacao: 'pendente', imovel };
    await tx.update(listing).set(confirmacao(agora)).where(eq(listing.id, listingId));
    return { situacao: 'confirmado', imovel, mudou: { orgId, listingId } };
  });
}
