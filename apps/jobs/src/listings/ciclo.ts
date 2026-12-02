// Ciclo de vida diário dos anúncios (E10-06; RF-45, RF-46, D21), uma organização por vez (RLS).
// Idempotente: cada passo parte do estado do banco e registra o que já fez, então rodar de novo,
// ou retomar depois de uma falha, não repete nem perde aviso.
// - 90 dias sem notícia: pausa. A pausa e a pendência de aviso entram juntas no `audit_log`.
// - 60 dias sem notícia: pede a confirmação (`alerta_disponibilidade_em`).
// - 30 dias depois de vendido/alugado: a view pública já esconde; aqui sai o `listing.changed`.
// - 30 dias na lixeira: apaga, menos o que tem lead, visita ou desbloqueio (docs/db.md).
import {
  auditLog,
  type Database,
  lead,
  listing,
  listingPhoto,
  listJobOrganizations,
  locationUnlock,
  membership,
  type Transaction,
  visit,
  withJob,
} from '@imobiliary/db';
import type { QueuePayload } from '@imobiliary/shared/contracts';
import {
  diasAntes,
  PRAZOS_DIAS,
  STATUS_CONFIRMAVEIS,
  ultimaNoticia,
} from '@imobiliary/shared/lifecycle';
import { and, eq, gte, inArray, isNotNull, isNull, lte, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

type Evento = 'listing.changed' | 'notify.send';

export interface Envio<E extends Evento> {
  /** O mesmo fato gera o mesmo id: o consumidor reconhece a repetição. */
  id: string;
  dados: QueuePayload<E>;
}

export interface Saidas {
  publicar<E extends Evento>(evento: E, envios: Envio<E>[]): Promise<void>;
  /** Originais das fotos no R2; apagar o que já não existe não é erro. */
  apagarArquivos(chaves: string[]): Promise<void>;
}

export interface Dependencias {
  /** Login do papel `imobiliary_jobs`. */
  db: Database;
  saidas: Saidas;
  /** O relógio vem de fora: no Worker é o instante do cron. */
  agora: Date;
}

export interface Resumo {
  alertados: number;
  pausados: number;
  sairamDaVitrine: number;
  apagados: number;
}

export const ACOES = {
  pausa: 'imovel.pausa_automatica',
  pausaAvisada: 'imovel.pausa_avisada',
  saiuDaVitrine: 'imovel.saiu_da_vitrine',
  apagado: 'imovel.excluido_definitivamente',
} as const;

interface Organizacao extends Dependencias {
  orgId: string;
  /** Conta cancelada não recebe aviso. */
  avisar: boolean;
  noBanco: <T>(run: (tx: Transaction) => Promise<T>) => Promise<T>;
}

const noticia = sql`greatest(${listing.publicadoEm}, ${listing.confirmadoEm}, ${listing.atualizadoEm})`;

const semNoticiaDesde = (corte: Date) =>
  and(
    inArray(listing.status, [...STATUS_CONFIRMAVEIS]),
    isNull(listing.excluidoEm),
    sql`${noticia} <= ${corte.toISOString()}::timestamptz`,
  );

/** O job não é uma alteração do anúncio: sem isto, o próprio aviso zeraria a contagem. */
const manterData = () => ({ atualizadoEm: sql`${listing.atualizadoEm}` });

const doResponsavel = and(
  eq(membership.orgId, listing.orgId),
  eq(membership.userId, listing.responsavelId),
);

/** Responsável que saiu da equipe não recebe: o aviso vai aos gestores. */
const destinatario = (orgId: string, responsavelId: string, ativo: boolean | null) =>
  ativo
    ? ({ tipo: 'usuario', orgId, userId: responsavelId } as const)
    : ({ tipo: 'gestores', orgId } as const);

async function idEstavel(...partes: string[]) {
  const resumo = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(partes.join('|')));
  return Array.from(new Uint8Array(resumo), (b) => b.toString(16).padStart(2, '0')).join('');
}

function mudancas(orgId: string, itens: { chave: string; listingId: string }[]) {
  return Promise.all(
    itens.map(async ({ chave, listingId }) => ({
      id: await idEstavel('listing.changed', chave),
      dados: { orgId, listingId },
    })),
  );
}

function pausar({ orgId, agora, noBanco }: Organizacao) {
  return noBanco(async (tx) => {
    const linhas = await tx
      .select({
        id: listing.id,
        publicadoEm: listing.publicadoEm,
        confirmadoEm: listing.confirmadoEm,
        atualizadoEm: listing.atualizadoEm,
      })
      .from(listing)
      .where(semNoticiaDesde(diasAntes(agora, PRAZOS_DIAS.pausa)))
      .for('update');
    if (!linhas.length) return 0;
    const ids = linhas.map((linha) => linha.id);
    await tx
      .update(listing)
      .set({ status: 'pausado', ...manterData() })
      .where(inArray(listing.id, ids));
    await tx.insert(auditLog).values(
      linhas.map((linha) => ({
        orgId,
        acao: ACOES.pausa,
        alvo: linha.id,
        dados: { ultimaNoticia: ultimaNoticia(linha).toISOString() },
        criadoEm: agora,
      })),
    );
    return linhas.length;
  });
}

/** Esvazia a pendência deixada por `pausar`, desta execução ou de uma que falhou no envio. */
async function avisarPausas({ orgId, agora, saidas, avisar, noBanco }: Organizacao) {
  const pendentes = await noBanco((tx) => {
    const avisada = alias(auditLog, 'avisada');
    return tx
      .select({
        pausaId: auditLog.id,
        listingId: auditLog.alvo,
        status: listing.status,
        excluidoEm: listing.excluidoEm,
        responsavelId: listing.responsavelId,
        ativo: membership.ativo,
      })
      .from(auditLog)
      .leftJoin(listing, eq(listing.id, auditLog.alvo))
      .leftJoin(membership, doResponsavel)
      .where(
        and(
          eq(auditLog.acao, ACOES.pausa),
          notExists(
            tx
              .select({ id: avisada.id })
              .from(avisada)
              .where(and(eq(avisada.acao, ACOES.pausaAvisada), eq(avisada.alvo, auditLog.id))),
          ),
        ),
      );
  });
  if (!pendentes.length) return;

  await saidas.publicar(
    'listing.changed',
    await mudancas(
      orgId,
      pendentes.map((p) => ({ chave: p.pausaId, listingId: p.listingId! })),
    ),
  );
  // Quem já reativou ou excluiu não precisa mais saber da pausa.
  const aindaPausados = pendentes.filter(
    (p) => avisar && p.status === 'pausado' && !p.excluidoEm && p.responsavelId,
  );
  await saidas.publicar(
    'notify.send',
    await Promise.all(
      aindaPausados.map(async (p) => ({
        id: await idEstavel('anuncio_pausado', p.pausaId),
        dados: {
          destinatario: destinatario(orgId, p.responsavelId!, p.ativo),
          aviso: { modelo: 'anuncio_pausado' as const, listingId: p.listingId! },
        },
      })),
    ),
  );
  await noBanco((tx) =>
    tx.insert(auditLog).values(
      pendentes.map((p) => ({
        orgId,
        acao: ACOES.pausaAvisada,
        alvo: p.pausaId,
        criadoEm: agora,
      })),
    ),
  );
}

async function alertar({ orgId, agora, saidas, avisar, noBanco }: Organizacao) {
  if (!avisar) return 0;
  // Um alerta por período parado: alteração posterior ao último abre um período novo.
  const pendente = and(
    semNoticiaDesde(diasAntes(agora, PRAZOS_DIAS.alerta)),
    or(
      isNull(listing.alertaDisponibilidadeEm),
      sql`${listing.alertaDisponibilidadeEm} < ${noticia}`,
    ),
  );
  const linhas = await noBanco((tx) =>
    tx
      .select({
        id: listing.id,
        responsavelId: listing.responsavelId,
        ativo: membership.ativo,
        publicadoEm: listing.publicadoEm,
        confirmadoEm: listing.confirmadoEm,
        atualizadoEm: listing.atualizadoEm,
      })
      .from(listing)
      .leftJoin(membership, doResponsavel)
      .where(pendente),
  );
  if (!linhas.length) return 0;
  // Publica antes de marcar: se a fila falhar, o alerta continua pendente.
  await saidas.publicar(
    'notify.send',
    await Promise.all(
      linhas.map(async (linha) => ({
        id: await idEstavel('confirmar', linha.id, ultimaNoticia(linha).toISOString()),
        dados: {
          destinatario: destinatario(orgId, linha.responsavelId, linha.ativo),
          aviso: { modelo: 'confirmar_disponibilidade' as const, listingId: linha.id },
        },
      })),
    ),
  );
  const ids = linhas.map((linha) => linha.id);
  await noBanco((tx) =>
    tx
      .update(listing)
      .set({ alertaDisponibilidadeEm: agora, ...manterData() })
      .where(and(inArray(listing.id, ids), pendente)),
  );
  return linhas.length;
}

async function retirarVendidos({ orgId, agora, saidas, noBanco }: Organizacao) {
  const linhas = await noBanco((tx) =>
    tx
      .select({ id: listing.id, vendidoEm: listing.vendidoEm })
      .from(listing)
      .where(
        and(
          inArray(listing.status, ['vendido', 'alugado']),
          isNull(listing.excluidoEm),
          isNotNull(listing.publicadoEm),
          lte(listing.vendidoEm, diasAntes(agora, PRAZOS_DIAS.selo)),
          notExists(
            tx
              .select({ id: auditLog.id })
              .from(auditLog)
              .where(
                and(
                  eq(auditLog.acao, ACOES.saiuDaVitrine),
                  eq(auditLog.alvo, listing.id),
                  gte(auditLog.criadoEm, listing.vendidoEm),
                ),
              ),
          ),
        ),
      ),
  );
  if (!linhas.length) return 0;
  await saidas.publicar(
    'listing.changed',
    await mudancas(
      orgId,
      linhas.map((l) => ({ chave: `saiu|${l.id}|${l.vendidoEm!.toISOString()}`, listingId: l.id })),
    ),
  );
  await noBanco((tx) =>
    tx
      .insert(auditLog)
      .values(
        linhas.map((l) => ({ orgId, acao: ACOES.saiuDaVitrine, alvo: l.id, criadoEm: agora })),
      ),
  );
  return linhas.length;
}

/** Imóvel com contato registrado fica: o histórico do lead e a prova de apresentação apontam nele. */
function prazoDaLixeiraVencido(tx: Transaction, agora: Date) {
  const semLinhas = (tabela: typeof lead | typeof visit | typeof locationUnlock) =>
    notExists(
      tx
        .select({ um: sql`1` })
        .from(tabela)
        .where(eq(tabela.listingId, listing.id)),
    );
  return and(
    lte(listing.excluidoEm, diasAntes(agora, PRAZOS_DIAS.lixeira)),
    semLinhas(lead),
    semLinhas(visit),
    semLinhas(locationUnlock),
  );
}

async function esvaziarLixeira({ orgId, agora, saidas, noBanco }: Organizacao) {
  const vencidos = await noBanco((tx) =>
    tx.select({ id: listing.id }).from(listing).where(prazoDaLixeiraVencido(tx, agora)),
  );
  let apagados = 0;
  for (const { id } of vencidos) {
    // Um por transação: falha no R2 ou na fila desfaz só este, que volta na próxima execução.
    const apagou = await noBanco(async (tx) => {
      const [linha] = await tx
        .select({ id: listing.id })
        .from(listing)
        .where(and(eq(listing.id, id), prazoDaLixeiraVencido(tx, agora)))
        .for('update');
      if (!linha) return false;
      const fotos = await tx
        .select({ chave: listingPhoto.r2Key })
        .from(listingPhoto)
        .where(eq(listingPhoto.listingId, id));
      await tx.delete(listing).where(eq(listing.id, id));
      await tx.insert(auditLog).values({ orgId, acao: ACOES.apagado, alvo: id, criadoEm: agora });
      await saidas.publicar(
        'listing.changed',
        await mudancas(orgId, [{ chave: `apagado|${id}`, listingId: id }]),
      );
      await saidas.apagarArquivos(fotos.map((foto) => foto.chave));
      return true;
    });
    if (apagou) apagados++;
  }
  return apagados;
}

/** Uma organização com defeito não segura as outras; o primeiro erro sobe e a fila reentrega. */
export async function executarCiclo(deps: Dependencias): Promise<Resumo> {
  const resumo: Resumo = { alertados: 0, pausados: 0, sairamDaVitrine: 0, apagados: 0 };
  const falhas: unknown[] = [];
  for (const { orgId, statusConta } of await listJobOrganizations(deps.db)) {
    const organizacao: Organizacao = {
      ...deps,
      orgId,
      avisar: statusConta !== 'cancelada',
      noBanco: (run) => withJob(deps.db, { orgId }, run),
    };
    try {
      resumo.pausados += await pausar(organizacao);
      await avisarPausas(organizacao);
      resumo.alertados += await alertar(organizacao);
      resumo.sairamDaVitrine += await retirarVendidos(organizacao);
      resumo.apagados += await esvaziarLixeira(organizacao);
    } catch (erro) {
      falhas.push(erro);
    }
  }
  if (falhas.length) throw falhas[0];
  return resumo;
}
