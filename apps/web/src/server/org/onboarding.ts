// Onboarding (T8, §7.3): estado, dados com aceites e conclusão. Fora do §10.5.2, como criar a
// organização; endereço e CRECI são gravados por `org.update`. Sem APIs do Worker.
import {
  auditLog,
  BASE_DOMAIN,
  featureFlag,
  grantConsent,
  listConsents,
  organization,
  revokeConsent,
  user,
  type Transaction,
} from '@imobiliary/db';
import { consentText, CURRENT_CONSENT_VERSION } from '@imobiliary/shared/consent';
import {
  ApiException,
  parseInput,
  queueMessage,
  type ConsentPurpose,
  type Creci,
  type OrgType,
} from '@imobiliary/shared/contracts';
import { and, eq, inArray } from 'drizzle-orm';

import type { ContextoMembro } from './acesso';
import { situacaoDoCreci, type PublicarAviso, type SituacaoDoCreci } from './creci';
import { DadosPessoais } from './entradas';
import { ehGestor } from './papeis';

/** Linha de `feature_flag` que mostra a importação (liga depois do E13). */
export const FLAG_DE_IMPORTACAO = 'importacao';
const CONCLUIDO = 'onboarding.concluido';
const BOAS_VINDAS = 'onboarding.boas_vindas';

export interface EstadoDoOnboarding {
  gestor: boolean;
  tipo: OrgType;
  usuario: { nome: string; telefone: string; avisoWhatsapp: boolean };
  /** Aceite vigente da versão atual. O DPA é da organização: quem não é gestor não responde. */
  aceites: { termos: boolean; dpa: boolean };
  /** Nome, WhatsApp e aceites obrigatórios gravados. */
  dadosCompletos: boolean;
  creci: Creci;
  slug: string;
  dominioBase: string;
  situacao: SituacaoDoCreci;
  /** Fim do teste grátis, enquanto a conta está nele. */
  testeTerminaEm: string | null;
  importacao: boolean;
  concluido: boolean;
}

async function aceitou(tx: Transaction, finalidade: ConsentPurpose, titularId: string) {
  const titularTipo = finalidade === 'dpa' ? 'org' : 'usuario';
  const historico = await listConsents(tx, { titularTipo, titularId });
  return historico.some(
    (c) =>
      c.finalidade === finalidade &&
      c.textoVersao === CURRENT_CONSENT_VERSION[finalidade] &&
      !c.revogadoEm,
  );
}

async function lerAceites(tx: Transaction, { orgId, userId, papel }: ContextoMembro) {
  return {
    termos: await aceitou(tx, 'termos', userId),
    dpa: !ehGestor(papel) || (await aceitou(tx, 'dpa', orgId)),
  };
}

async function lerUsuario(tx: Transaction, userId: string) {
  const [linha] = await tx
    .select({ nome: user.nome, telefone: user.telefone, avisoWhatsapp: user.avisoWhatsappOptin })
    .from(user)
    .where(eq(user.id, userId));
  if (!linha) throw new ApiException('nao_encontrado');
  return { ...linha, telefone: linha.telefone ?? '' };
}

async function lerOrganizacao(tx: Transaction, orgId: string) {
  const [org] = await tx.select().from(organization).where(eq(organization.id, orgId));
  if (!org) throw new ApiException('nao_encontrado');
  return org;
}

/** A linha da organização vale mais que a geral. */
async function importacaoLigada(tx: Transaction) {
  const linhas = await tx
    .select({ orgId: featureFlag.orgId, valor: featureFlag.valor })
    .from(featureFlag)
    .where(eq(featureFlag.chave, FLAG_DE_IMPORTACAO));
  return (linhas.find((l) => l.orgId) ?? linhas[0])?.valor === true;
}

/** Quais das marcas desta pessoa já estão no registro da organização. */
async function marcas(tx: Transaction, { orgId, userId }: ContextoMembro) {
  const linhas = await tx
    .select({ acao: auditLog.acao, criadoEm: auditLog.criadoEm })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.orgId, orgId),
        eq(auditLog.atorId, userId),
        inArray(auditLog.acao, [CONCLUIDO, BOAS_VINDAS]),
      ),
    );
  return new Map(linhas.map((l) => [l.acao, l.criadoEm]));
}

export function lerOnboarding(contexto: ContextoMembro): Promise<EstadoDoOnboarding> {
  const { noBanco, orgId, userId, papel } = contexto;
  return noBanco(async (tx) => {
    const org = await lerOrganizacao(tx, orgId);
    const usuario = await lerUsuario(tx, userId);
    const aceites = await lerAceites(tx, contexto);
    return {
      gestor: ehGestor(papel),
      tipo: org.tipo,
      usuario,
      aceites,
      dadosCompletos: Boolean(usuario.telefone) && aceites.termos && aceites.dpa,
      creci: {
        numero: org.creciNumero ?? '',
        uf: org.creciUf as Creci['uf'],
        tipo: org.tipo === 'imobiliaria' ? 'J' : 'F',
      },
      slug: org.slug,
      dominioBase: BASE_DOMAIN,
      situacao: await situacaoDoCreci(tx, org),
      testeTerminaEm:
        org.statusConta === 'teste' ? (org.testeTerminaEm?.toISOString() ?? null) : null,
      importacao: await importacaoLigada(tx),
      concluido: (await marcas(tx, contexto)).has(CONCLUIDO),
    };
  });
}

/** Para o início do painel, enquanto o CRECI não é aprovado. */
export function lerSituacaoDoCreci({ noBanco, orgId }: ContextoMembro) {
  return noBanco(async (tx) => situacaoDoCreci(tx, await lerOrganizacao(tx, orgId)));
}

/**
 * Passo "dados": nome, WhatsApp, aviso (opt-in, RF-57) e aceites (E18-01). Tudo na mesma
 * transação: sem os aceites obrigatórios, nada é gravado.
 */
export async function salvarDados(
  contexto: ContextoMembro,
  data: unknown,
  ipHash: string | null,
): Promise<{ ok: true }> {
  const { nome, telefone, termos, dpa, avisoWhatsapp } = parseInput(DadosPessoais, data);
  const { noBanco, orgId, userId, papel } = contexto;
  // Versão desconhecida não prova nada: recusa antes de abrir a transação.
  for (const [finalidade, versao] of [
    ['termos', termos],
    ['dpa', dpa],
    ['aviso_whatsapp', avisoWhatsapp],
  ] as const) {
    if (versao !== null) consentText(finalidade, versao);
  }

  await noBanco(async (tx) => {
    await tx.update(user).set({ nome, telefone }).where(eq(user.id, userId));
    if (termos) {
      await grantConsent(tx, {
        finalidade: 'termos',
        titularId: userId,
        textoVersao: termos,
        ipHash,
      });
    }
    if (dpa && ehGestor(papel)) {
      await grantConsent(tx, { finalidade: 'dpa', titularId: orgId, textoVersao: dpa, ipHash });
    }
    const aviso = { finalidade: 'aviso_whatsapp', titularId: userId } as const;
    if (avisoWhatsapp) await grantConsent(tx, { ...aviso, textoVersao: avisoWhatsapp, ipHash });
    else await revokeConsent(tx, aviso);

    const aceites = await lerAceites(tx, contexto);
    if (!aceites.termos) throw new ApiException('validacao', 'Aceite os Termos de uso');
    if (!aceites.dpa) throw new ApiException('validacao', 'Aceite o Contrato de operador de dados');
  });
  return { ok: true };
}

/** Id estável (no formato do contrato): a repetição não vira um segundo aviso. */
async function idDasBoasVindas(orgId: string, userId: string) {
  const bytes = new TextEncoder().encode(`${orgId}:${userId}`);
  const resumo = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return `bv-${Array.from(resumo, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 60)}`;
}

/**
 * Fim do onboarding e aviso de boas-vindas (`notify.send`; o canal é da E11-04). Fila fora do ar
 * não prende a pessoa: o aviso fica pendente e sai na próxima chamada.
 */
export async function concluirOnboarding(
  contexto: ContextoMembro,
  publicar: PublicarAviso,
): Promise<{ ok: true }> {
  const { noBanco, orgId, userId } = contexto;
  const marca = (acao: string) => ({ orgId, atorId: userId, acao, alvo: userId });

  const pendente = await noBanco(async (tx) => {
    const aceites = await lerAceites(tx, contexto);
    if (!(await lerUsuario(tx, userId)).telefone || !aceites.termos || !aceites.dpa) {
      throw new ApiException('conflito', 'Complete os seus dados primeiro');
    }
    const feitas = await marcas(tx, contexto);
    let concluidoEm = feitas.get(CONCLUIDO);
    if (!concluidoEm) {
      const [linha] = await tx.insert(auditLog).values(marca(CONCLUIDO)).returning();
      concluidoEm = linha!.criadoEm;
    }
    return feitas.has(BOAS_VINDAS) ? null : concluidoEm;
  });
  if (!pendente) return { ok: true };

  try {
    await publicar(
      queueMessage<'notify.send'>(
        'notify.send',
        { destinatario: { tipo: 'usuario', orgId, userId }, aviso: { modelo: 'boas_vindas' } },
        { id: await idDasBoasVindas(orgId, userId), ocorridoEm: pendente.toISOString() },
      ),
    );
  } catch {
    return { ok: true };
  }
  await noBanco((tx) => tx.insert(auditLog).values(marca(BOAS_VINDAS)));
  return { ok: true };
}
