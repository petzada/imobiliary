// Registro completo de um imóvel para o painel e a cópia em rascunho (RF-46). A etapa de dados
// (E10-03) e a revisão (E10-07) partem de `detalhar`.
import {
  BASE_DOMAIN,
  listing,
  listingPhoto,
  organization,
  user,
  type Transaction,
} from '@imobiliary/db';
import {
  ApiException,
  checkPublish,
  type Feature,
  type FnOutput,
  type FnParsed,
  type ListingPrivate,
} from '@imobiliary/shared/contracts';
import { and, asc, eq, isNull } from 'drizzle-orm';

import type { ContextoMembro } from '../org/acesso';
import { escopoDeLeitura, podeEditar, resumir } from './carteira';

type Linha = typeof listing.$inferSelect;
type Quem = Pick<ContextoMembro, 'papel' | 'userId'>;

const iso = (data: Date | null) => data?.toISOString() ?? null;

function paraContrato(linha: Linha): ListingPrivate {
  const { importFonte, importIdExterno, ...campos } = linha;
  // As colunas que sobram (busca, confirmação da localização) o contrato descarta na saída.
  return {
    ...campos,
    caracteristicas: campos.caracteristicas as Feature[],
    origemImport:
      importFonte && importIdExterno ? { fonte: importFonte, idExterno: importIdExterno } : null,
    publicadoEm: iso(campos.publicadoEm),
    confirmadoEm: iso(campos.confirmadoEm),
    alertaDisponibilidadeEm: iso(campos.alertaDisponibilidadeEm),
    vendidoEm: iso(campos.vendidoEm),
    excluidoEm: iso(campos.excluidoEm),
    criadoEm: campos.criadoEm.toISOString(),
    atualizadoEm: campos.atualizadoEm.toISOString(),
  };
}

export async function detalhar(
  tx: Transaction,
  quem: Quem,
  listingId: string,
): Promise<FnOutput<'listings.get'>> {
  const escopo = await escopoDeLeitura(tx, quem);
  const [linha] = await tx
    .select()
    .from(listing)
    .where(and(eq(listing.id, listingId), escopo));
  if (!linha) throw new ApiException('nao_encontrado');

  const fotos = await tx
    .select()
    .from(listingPhoto)
    .where(eq(listingPhoto.listingId, listingId))
    .orderBy(asc(listingPhoto.ordem), asc(listingPhoto.id));
  const [responsavel] = await tx
    .select({ id: user.id, nome: user.nome })
    .from(user)
    .where(eq(user.id, linha.responsavelId));
  const [org] = await tx.select({ slug: organization.slug }).from(organization);
  if (!responsavel || !org) throw new ApiException('nao_encontrado');
  const [resumo] = await resumir(tx, quem, eq(listing.id, listingId));

  const registro = paraContrato(linha);
  const naVitrine = !linha.excluidoEm && !['rascunho', 'pausado'].includes(linha.status);
  return {
    listing: registro,
    fotos: fotos.map((foto) => ({
      id: foto.id,
      listingId: foto.listingId,
      r2Key: foto.r2Key,
      ordem: foto.ordem,
      capa: foto.capa,
      largura: foto.largura,
      altura: foto.altura,
      phash: foto.phash,
      comodoIa: foto.comodoIa,
      comodoEditado: foto.comodoEditado,
      qualidadeFlags: foto.qualidadeFlags,
      status: foto.status,
      // As variantes públicas são do E10-05.
      urls: null,
    })),
    responsavel,
    publicacao: checkPublish(registro, fotos.filter((foto) => foto.status === 'pronta').length),
    podeEditar: podeEditar(quem, linha.responsavelId),
    estatisticas: {
      fichas30d: resumo?.fichas30d ?? 0,
      contatos30d: resumo?.contatos30d ?? 0,
      leads30d: resumo?.leads30d ?? 0,
    },
    urlPublica: naVitrine
      ? `https://${org.slug}.${BASE_DOMAIN}/${linha.slug}-${linha.codigo}`
      : null,
  };
}

// Sem 0/O e 1/I: o código é ditado por telefone.
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const novoCodigo = (tamanho = 6) =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(tamanho)),
    (byte) => ALFABETO[byte % ALFABETO.length],
  ).join('');

/**
 * Cópia em rascunho, com o mesmo responsável. As fotos não vão junto: cada arquivo do R2
 * pertence a um imóvel só.
 */
export function duplicarImovel(
  { noBanco, orgId, ...quem }: ContextoMembro,
  { listingId }: FnParsed<'listings.duplicate'>,
): Promise<FnOutput<'listings.duplicate'>> {
  return noBanco(async (tx) => {
    const [origem] = await tx
      .select()
      .from(listing)
      .where(and(eq(listing.id, listingId), isNull(listing.excluidoEm)));
    if (!origem) throw new ApiException('nao_encontrado');
    if (!podeEditar(quem, origem.responsavelId)) throw new ApiException('sem_permissao');

    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const [copia] = await tx
        .insert(listing)
        .values({
          ...origem,
          // O banco gera id, datas e o ponto público (gatilho).
          id: undefined,
          geomPublica: undefined,
          criadoEm: undefined,
          atualizadoEm: undefined,
          orgId,
          codigo: novoCodigo(),
          status: 'rascunho',
          importFonte: null,
          importIdExterno: null,
          publicadoEm: null,
          confirmadoEm: null,
          alertaDisponibilidadeEm: null,
          vendidoEm: null,
        })
        .onConflictDoNothing({ target: [listing.orgId, listing.codigo] })
        .returning({ id: listing.id });
      if (copia) return detalhar(tx, quem, copia.id);
    }
    throw new ApiException('conflito');
  });
}
