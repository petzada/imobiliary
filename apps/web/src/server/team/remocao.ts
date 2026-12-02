// `team.remove` (RF-74): quem sai deixa de ocupar assento e os imóveis e leads dele passam, na
// mesma transação, a quem o gestor escolheu. O vínculo fica desativado: o histórico mantém o nome.
import { lead, leadEvent, listing, membership } from '@imobiliary/db';
import { ApiException, type FnOutput, type FnParsed } from '@imobiliary/shared/contracts';
import { eq, inArray } from 'drizzle-orm';

import { conferirVinculo, type ContextoMembro } from '../org/acesso';
import { ehPapelAtivo } from '../org/papeis';
import { avisarCobranca, type CobrancaDeAssentos } from './cobranca';
import { travarEquipe } from './trava';

export async function removerDaEquipe(
  { orgId, userId, noBanco }: ContextoMembro,
  { userId: saindo, novoResponsavelId }: FnParsed<'team.remove'>,
  cobranca: CobrancaDeAssentos,
): Promise<FnOutput<'team.remove'>> {
  const imoveisReatribuidos = await noBanco(async (tx) => {
    await travarEquipe(tx, orgId);
    // Dois gestores se removendo ao mesmo tempo: quem perdeu o vínculo na espera para aqui.
    await conferirVinculo(tx, { orgId, userId }, 'gestor');
    const vinculos = await tx
      .select()
      .from(membership)
      .where(inArray(membership.userId, [saindo, novoResponsavelId]));
    const de = (id: string) => vinculos.find((v) => v.userId === id);

    const alvo = de(saindo);
    if (!alvo?.ativo) throw new ApiException('nao_encontrado', 'Essa pessoa não está na equipe');
    if (alvo.papel === 'owner') {
      throw new ApiException('sem_permissao', 'O dono da conta não pode ser removido');
    }
    if (saindo === userId) {
      throw new ApiException('sem_permissao', 'Peça a outro administrador para remover você');
    }
    const novo = de(novoResponsavelId);
    if (!novo?.ativo || !ehPapelAtivo(novo.papel)) {
      const mensagem = 'Escolha alguém ativo na equipe';
      throw new ApiException('validacao', mensagem, [{ campo: 'novoResponsavelId', mensagem }]);
    }

    // Inclui a lixeira: imóvel restaurado não volta para quem saiu.
    const imoveis = await tx
      .update(listing)
      .set({ responsavelId: novoResponsavelId })
      .where(eq(listing.responsavelId, saindo))
      .returning({ id: listing.id });
    const leads = await tx
      .update(lead)
      .set({ atribuidoA: novoResponsavelId })
      .where(eq(lead.atribuidoA, saindo))
      .returning({ id: lead.id });
    if (leads.length > 0) {
      await tx.insert(leadEvent).values(
        leads.map(({ id }) => ({
          orgId,
          leadId: id,
          tipo: 'atribuicao' as const,
          autorId: userId,
          dados: { de: saindo, para: novoResponsavelId },
        })),
      );
    }
    await tx
      .update(membership)
      .set({ ativo: false, rodizio: false })
      .where(eq(membership.userId, saindo));
    return imoveis.length;
  });

  await avisarCobranca(cobranca, orgId, noBanco);
  return { imoveisReatribuidos };
}
