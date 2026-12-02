// Carteira do painel (E10-01, RF-45, RF-46): lista com filtros, status em lote e lixeira.
// As consultas não filtram por organização de propósito: quem isola é o RLS da transação.
import {
  lead,
  listing,
  listingPhoto,
  organization,
  usageDaily,
  type Transaction,
} from '@imobiliary/db';
import {
  ApiException,
  type FnOutput,
  type FnParsed,
  type ListingSummary,
} from '@imobiliary/shared/contracts';
import { dayInSaoPaulo } from '@imobiliary/shared/format';
import { diasAntes, ehConfirmavel, PRAZOS_DIAS } from '@imobiliary/shared/lifecycle';
import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  not,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';

import type { ContextoMembro } from '../org/acesso';
import { ehGestor } from '../org/papeis';
import { urlDaCapa } from './fotos';
import { motivoDaRecusa } from './regras';

const DIA = 86_400_000;
const JANELA_DIAS = 30;

type Quem = Pick<ContextoMembro, 'papel' | 'userId'>;

/** Importado sem conferência entra na fila junto com quem não tem ponto (E13-04). */
const semLocalizacao = or(
  isNull(listing.geom),
  and(isNotNull(listing.importFonte), isNull(listing.localizacaoConfirmadaEm)),
)!;

const semAcento = (valor: SQL | string) => sql`public.f_unaccent(lower(${valor}))`;
const literal = (texto: string) => texto.replace(/[\\%_]/g, '\\$&');

/**
 * O que a pessoa enxerga (PRD §2): gestor vê tudo; corretor vê os próprios imóveis e, se a
 * imobiliária permitir, a carteira inteira.
 */
export async function escopoDeLeitura(tx: Transaction, quem: Quem): Promise<SQL | undefined> {
  if (ehGestor(quem.papel)) return undefined;
  const [org] = await tx.select({ aberta: organization.corretorVeCarteira }).from(organization);
  return org?.aberta ? undefined : eq(listing.responsavelId, quem.userId);
}

/** Só o responsável e o gestor alteram o imóvel. */
export const podeEditar = (quem: Quem, responsavelId: string) =>
  ehGestor(quem.papel) || responsavelId === quem.userId;

/** Leads de imóvel alheio não aparecem para o corretor, nem como número. */
const leadsDe = (quem: Quem) =>
  ehGestor(quem.papel) ? undefined : eq(lead.atribuidoA, quem.userId);

const desde = (agora: Date) => new Date(agora.getTime() - JANELA_DIAS * DIA);
const diaInicial = (agora: Date) =>
  dayInSaoPaulo(new Date(agora.getTime() - (JANELA_DIAS - 1) * DIA));

/** Linhas da carteira com capa, fotos e números dos últimos 30 dias. */
export async function resumir(
  tx: Transaction,
  quem: Quem,
  onde: SQL | undefined,
  pagina?: { limite: number; salto: number },
  agora = new Date(),
): Promise<ListingSummary[]> {
  const consulta = tx
    .select({
      id: listing.id,
      codigo: listing.codigo,
      slug: listing.slug,
      status: listing.status,
      finalidade: listing.finalidade,
      tipo: listing.tipo,
      titulo: listing.titulo,
      preco: listing.preco,
      bairro: listing.bairro,
      cidade: listing.cidade,
      responsavelId: listing.responsavelId,
      precisaLocalizacao: sql<boolean>`${semLocalizacao}`,
      publicadoEm: listing.publicadoEm,
      atualizadoEm: listing.atualizadoEm,
      excluidoEm: listing.excluidoEm,
    })
    .from(listing)
    .where(onde)
    .orderBy(desc(listing.atualizadoEm), listing.id);
  const linhas = await (pagina ? consulta.limit(pagina.limite).offset(pagina.salto) : consulta);
  if (!linhas.length) return [];
  const ids = linhas.map((linha) => linha.id);

  const fotos = await tx
    .select({
      listingId: listingPhoto.listingId,
      prontas: count(),
      capa: sql<string>`(array_agg(${listingPhoto.r2Key} ORDER BY ${listingPhoto.capa} DESC, ${listingPhoto.ordem}))[1]`,
    })
    .from(listingPhoto)
    .where(and(inArray(listingPhoto.listingId, ids), eq(listingPhoto.status, 'pronta')))
    .groupBy(listingPhoto.listingId);
  const leads = await tx
    .select({ listingId: lead.listingId, total: count() })
    .from(lead)
    .where(and(inArray(lead.listingId, ids), gte(lead.criadoEm, desde(agora)), leadsDe(quem)))
    .groupBy(lead.listingId);
  const uso = await tx
    .select({
      listingId: usageDaily.listingId,
      evento: usageDaily.evento,
      total: sql<number>`sum(${usageDaily.total})::int`,
    })
    .from(usageDaily)
    .where(and(inArray(usageDaily.listingId, ids), gte(usageDaily.dia, diaInicial(agora))))
    .groupBy(usageDaily.listingId, usageDaily.evento);

  const fotosDe = new Map(fotos.map((f) => [f.listingId, f]));
  const leadsDoImovel = new Map(leads.map((l) => [l.listingId, l.total]));
  const usoDe = (id: string, evento: string) =>
    uso.find((u) => u.listingId === id && u.evento === evento)?.total ?? 0;

  return linhas.map((linha) => {
    const foto = fotosDe.get(linha.id);
    return {
      ...linha,
      capaUrl: foto ? urlDaCapa(foto.capa) : null,
      fotosProntas: foto?.prontas ?? 0,
      fichas30d: usoDe(linha.id, 'listing_open'),
      contatos30d: usoDe(linha.id, 'contact_click'),
      leads30d: leadsDoImovel.get(linha.id) ?? 0,
      publicadoEm: linha.publicadoEm?.toISOString() ?? null,
      atualizadoEm: linha.atualizadoEm.toISOString(),
      excluidoEm: linha.excluidoEm?.toISOString() ?? null,
    };
  });
}

export function listarImoveis(
  { noBanco, ...quem }: ContextoMembro,
  entrada: FnParsed<'listings.list'>,
  agora = new Date(),
): Promise<FnOutput<'listings.list'>> {
  const { pagina, porPagina } = entrada;
  return noBanco(async (tx) => {
    const escopo = await escopoDeLeitura(tx, quem);
    const busca = entrada.busca?.trim();
    const onde = and(
      escopo,
      // Passado o prazo, o que ainda está lá (tem lead) saiu da lixeira para a pessoa (RF-46).
      entrada.lixeira ? gt(listing.excluidoEm, inicioDaLixeira(agora)) : isNull(listing.excluidoEm),
      entrada.status?.length ? inArray(listing.status, entrada.status) : undefined,
      entrada.finalidade ? eq(listing.finalidade, entrada.finalidade) : undefined,
      entrada.cidade
        ? sql`${semAcento(sql`${listing.cidade}`)} = ${semAcento(entrada.cidade)}`
        : undefined,
      entrada.responsavelId ? eq(listing.responsavelId, entrada.responsavelId) : undefined,
      busca
        ? sql`${semAcento(sql`concat_ws(' ', ${listing.codigo}, ${listing.titulo}, ${listing.bairro}, ${listing.rua})`)} LIKE ${semAcento(`%${literal(busca)}%`)}`
        : undefined,
      entrada.precisaLocalizacao === undefined
        ? undefined
        : entrada.precisaLocalizacao
          ? semLocalizacao
          : not(semLocalizacao),
    );

    const itens = await resumir(
      tx,
      quem,
      onde,
      { limite: porPagina, salto: (pagina - 1) * porPagina },
      agora,
    );
    const [{ total } = { total: 0 }] = await tx
      .select({ total: count() })
      .from(listing)
      .where(onde);

    // Números do início (T9): o E10-08 troca a origem pelos agregados do E07-10.
    const uso = await tx
      .select({ evento: usageDaily.evento, total: sql<number>`sum(${usageDaily.total})::int` })
      .from(usageDaily)
      .where(gte(usageDaily.dia, diaInicial(agora)))
      .groupBy(usageDaily.evento);
    const usoDe = (evento: string) => uso.find((u) => u.evento === evento)?.total ?? 0;
    const [contatos] = await tx
      .select({
        leads30d: sql<number>`count(*) FILTER (WHERE ${lead.criadoEm} >= ${desde(agora).toISOString()}::timestamptz)::int`,
        leadsNovos: sql<number>`count(*) FILTER (WHERE ${lead.status} = 'novo')::int`,
      })
      .from(lead)
      .where(leadsDe(quem));
    const [rascunhos] = await tx
      .select({ total: count() })
      .from(listing)
      .where(and(escopo, isNull(listing.excluidoEm), eq(listing.status, 'rascunho')));

    return {
      itens,
      total,
      pagina,
      porPagina,
      resumo: {
        vitrine30d: usoDe('vitrine_view'),
        fichas30d: usoDe('listing_open'),
        contatos30d: usoDe('contact_click'),
        leads30d: contatos?.leads30d ?? 0,
        leadsNovos: contatos?.leadsNovos ?? 0,
        aRevisar: rascunhos?.total ?? 0,
      },
    };
  });
}

/** Exclusão anterior a este instante já passou do prazo. */
const inicioDaLixeira = (agora: Date) => diasAntes(agora, PRAZOS_DIAS.lixeira);

/** Trava as linhas pedidas e confere que todas existem e são de quem pode alterá-las. */
export async function travar(tx: Transaction, quem: Quem, listingIds: string[]) {
  const ids = [...new Set(listingIds)];
  const linhas = await tx
    .select({
      id: listing.id,
      status: listing.status,
      finalidade: listing.finalidade,
      responsavelId: listing.responsavelId,
      excluidoEm: listing.excluidoEm,
    })
    .from(listing)
    .where(inArray(listing.id, ids))
    .for('update');
  if (linhas.length !== ids.length) throw new ApiException('nao_encontrado');
  if (linhas.some((linha) => !podeEditar(quem, linha.responsavelId))) {
    throw new ApiException('sem_permissao');
  }
  return linhas;
}

/** Tudo ou nada: uma linha recusada desfaz o lote inteiro. */
export function mudarStatus(
  { noBanco, ...quem }: ContextoMembro,
  { listingIds, status }: FnParsed<'listings.setStatus'>,
  agora = new Date(),
): Promise<FnOutput<'listings.setStatus'>> {
  return noBanco(async (tx) => {
    const linhas = await travar(tx, quem, listingIds);
    for (const linha of linhas) {
      const motivo = motivoDaRecusa({ ...linha, excluido: linha.excluidoEm !== null }, status);
      if (motivo) throw new ApiException('conflito', motivo);
    }
    const mudam = linhas.filter((linha) => linha.status !== status).map((linha) => linha.id);
    if (mudam.length) {
      const saiu = status === 'vendido' || status === 'alugado';
      await tx
        .update(listing)
        .set({
          status,
          // O selo de 30 dias conta daqui (D21); voltar ao ar zera a contagem.
          vendidoEm: saiu ? agora : null,
          // Quem põe no ar ou reserva acabou de confirmar a situação do imóvel (RF-45).
          ...(ehConfirmavel(status) && { confirmadoEm: agora, alertaDisponibilidadeEm: null }),
        })
        .where(inArray(listing.id, mudam));
    }
    const ids = linhas.map((linha) => linha.id);
    return { itens: await resumir(tx, quem, inArray(listing.id, ids), undefined, agora) };
  });
}

/** Excluir e restaurar não são notícia do anúncio: não reiniciam os 60 e 90 dias (RF-45). */
const manterData = () => ({ atualizadoEm: sql`${listing.atualizadoEm}` });

/** Lixeira por 30 dias (RF-46). O status fica como estava, para o desfazer ser exato. */
export function moverParaLixeira(
  { noBanco, ...quem }: ContextoMembro,
  { listingIds }: FnParsed<'listings.trash'>,
  agora = new Date(),
): Promise<FnOutput<'listings.trash'>> {
  return noBanco(async (tx) => {
    const linhas = await travar(tx, quem, listingIds);
    const ids = linhas.filter((linha) => !linha.excluidoEm).map((linha) => linha.id);
    if (ids.length) {
      await tx
        .update(listing)
        .set({ excluidoEm: agora, ...manterData() })
        .where(inArray(listing.id, ids));
    }
    return { ok: true };
  });
}

export function restaurar(
  { noBanco, ...quem }: ContextoMembro,
  { listingIds }: FnParsed<'listings.restore'>,
  agora = new Date(),
): Promise<FnOutput<'listings.restore'>> {
  return noBanco(async (tx) => {
    const linhas = await travar(tx, quem, listingIds);
    const excluidos = linhas.filter((linha) => linha.excluidoEm);
    if (excluidos.some((linha) => linha.excluidoEm! <= inicioDaLixeira(agora))) {
      throw new ApiException('conflito', 'O prazo da lixeira acabou');
    }
    const ids = excluidos.map((linha) => linha.id);
    if (ids.length) {
      await tx
        .update(listing)
        .set({ excluidoEm: null, ...manterData() })
        .where(inArray(listing.id, ids));
    }
    return { ok: true };
  });
}
