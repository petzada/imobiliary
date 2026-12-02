// `org.update`: nome, endereço da vitrine, CRECI e opções da conta. A logo é da E09-04. Sem APIs
// do Worker.
import { auditLog, organization } from '@imobiliary/db';
import { ApiException, type FnOutput, type FnParsed } from '@imobiliary/shared/contracts';
import { eq } from 'drizzle-orm';

import type { ContextoMembro } from './acesso';
import { ACAO_CRECI_ENVIADO, situacaoDoCreci } from './creci';
import { detalharOrganizacao } from './detalhe';
import { ehReservado } from './slug';

/** Violação de unicidade do Postgres, direta ou embrulhada pelo Drizzle. */
const repetido = (erro: unknown) => {
  const { code, cause } = erro as { code?: string; cause?: { code?: string } };
  return (cause?.code ?? code) === '23505';
};

export async function atualizarOrganizacao(
  contexto: ContextoMembro,
  { logo, creci, ...campos }: FnParsed<'org.update'>,
): Promise<FnOutput<'org.update'>> {
  const { noBanco, orgId, userId } = contexto;
  if (logo !== undefined) {
    throw new ApiException('nao_implementado', 'O envio da logo ainda não está disponível');
  }
  if (campos.slug !== undefined && ehReservado(campos.slug)) {
    throw new ApiException('slug_indisponivel', 'Este endereço é reservado');
  }

  try {
    await noBanco(async (tx) => {
      const [org] = await tx
        .select()
        .from(organization)
        .where(eq(organization.id, orgId))
        .for('update');
      if (!org) throw new ApiException('nao_encontrado');

      let validacao = {};
      if (creci) {
        if (creci.tipo !== (org.tipo === 'imobiliaria' ? 'J' : 'F')) {
          throw new ApiException('validacao', 'Tipo de CRECI não combina com a conta');
        }
        const mudou = creci.numero !== org.creciNumero || creci.uf !== org.creciUf;
        // Igual ao anterior só conta como reenvio depois de uma recusa.
        if (mudou || (await situacaoDoCreci(tx, org)).estado === 'recusado') {
          validacao = {
            creciNumero: creci.numero,
            creciUf: creci.uf,
            creciTipo: creci.tipo,
            // CRECI trocado precisa ser validado de novo; a vitrine sai do ar até lá.
            creciValidadoEm: null,
          };
          await tx
            .insert(auditLog)
            .values({ orgId, atorId: userId, acao: ACAO_CRECI_ENVIADO, alvo: orgId });
        }
      }
      const mudancas = { ...campos, ...validacao };
      if (Object.keys(mudancas).length > 0) {
        await tx.update(organization).set(mudancas).where(eq(organization.id, orgId));
      }
    });
  } catch (erro) {
    // O endereço é a única coluna única daqui; quem decide a corrida é o banco.
    if (repetido(erro)) throw new ApiException('slug_indisponivel');
    throw erro;
  }
  return { ...(await detalharOrganizacao(contexto)), envio: null };
}
