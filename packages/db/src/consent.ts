// Registro e revogação de consentimento (E18-01, RNF-31). Rode dentro de `withOrg`, `withUser` ou
// `withJob`, na mesma transação do que depende dele: o RLS decide de quem se pode registrar.
// O banco não deixa reescrever o que foi registrado (migração 0007).
import { ConsentError, CONSENT_PURPOSES, consentText, isIpHash } from '@imobiliary/shared/consent';
import { Consent, ContactConsents, type ConsentPurpose } from '@imobiliary/shared/contracts';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { Transaction } from './access';
import { consent, lead, user } from './schema';

export interface ConsentRef {
  finalidade: ConsentPurpose;
  /** Lead (`contato`, `marketing`), usuário (`aviso_whatsapp`, `termos`) ou organização (`dpa`). */
  titularId: string;
}

export interface ConsentGrant extends ConsentRef {
  /** Versão do texto que a pessoa viu (`consentCheckbox`). */
  textoVersao: string;
  /** Saída de `hashIp`; nunca o IP. */
  ipHash?: string | null;
}

/** O contrato não tem `ip_hash`: ele não sai do banco. */
const toConsent = (row: typeof consent.$inferSelect): Consent =>
  Consent.parse({
    ...row,
    concedidoEm: row.concedidoEm.toISOString(),
    revogadoEm: row.revogadoEm?.toISOString() ?? null,
  });

const sameRef = ({ finalidade, titularId }: ConsentRef) =>
  and(
    eq(consent.titularTipo, CONSENT_PURPOSES[finalidade].titular),
    eq(consent.titularId, titularId),
    eq(consent.finalidade, finalidade),
  );

/** Reflete o aceite nas colunas do titular e devolve a organização da linha de `consent`. */
async function applyGrant(tx: Transaction, grant: ConsentGrant): Promise<string | null> {
  const { finalidade, titularId, textoVersao, ipHash } = grant;
  if (finalidade === 'contato' || finalidade === 'marketing') {
    const [row] = await tx
      .update(lead)
      .set(
        finalidade === 'marketing'
          ? { consentimentoMarketing: true }
          : { consentimentoTextoVersao: textoVersao, ...(ipHash && { ipHash }) },
      )
      .where(and(eq(lead.id, titularId), isNull(lead.anonimizadoEm)))
      .returning({ orgId: lead.orgId });
    if (!row) throw new ConsentError('Lead não encontrado nesta organização.');
    return row.orgId;
  }
  if (finalidade === 'aviso_whatsapp') {
    await tx.update(user).set({ avisoWhatsappOptin: true }).where(eq(user.id, titularId));
  }
  return finalidade === 'dpa' ? titularId : null;
}

/**
 * Grava o aceite com versão, data (do banco) e `ip_hash`. Repetir a mesma versão ainda vigente
 * devolve o registro que já existe.
 */
export async function grantConsent(tx: Transaction, grant: ConsentGrant): Promise<Consent> {
  const { finalidade, titularId, textoVersao, ipHash = null } = grant;
  consentText(finalidade, textoVersao);
  // Conferido aqui porque o erro do banco repetiria a linha recusada, com o valor, no log.
  if (ipHash !== null && !isIpHash(ipHash)) throw new ConsentError('ipHash inválido: use hashIp.');
  const orgId = await applyGrant(tx, grant);
  const [active] = await tx
    .select()
    .from(consent)
    .where(and(sameRef(grant), eq(consent.textoVersao, textoVersao), isNull(consent.revogadoEm)))
    .limit(1);
  if (active) return toConsent(active);
  const [row] = await tx
    .insert(consent)
    .values({
      orgId,
      titularTipo: CONSENT_PURPOSES[finalidade].titular,
      titularId,
      finalidade,
      textoVersao,
      ipHash,
    })
    .returning();
  return toConsent(row!);
}

/** Revoga o que estiver vigente (todas as versões) e desliga o uso. Devolve quantos registros. */
export async function revokeConsent(tx: Transaction, ref: ConsentRef): Promise<number> {
  const revoked = await tx
    .update(consent)
    .set({ revogadoEm: sql`now()` })
    .where(and(sameRef(ref), isNull(consent.revogadoEm)))
    .returning({ id: consent.id });
  if (ref.finalidade === 'marketing') {
    await tx.update(lead).set({ consentimentoMarketing: false }).where(eq(lead.id, ref.titularId));
  }
  if (ref.finalidade === 'aviso_whatsapp') {
    await tx.update(user).set({ avisoWhatsappOptin: false }).where(eq(user.id, ref.titularId));
  }
  return revoked.length;
}

/** Histórico de um titular, do mais antigo ao mais novo, com os revogados. */
export async function listConsents(
  tx: Transaction,
  titular: Pick<Consent, 'titularTipo' | 'titularId'>,
): Promise<Consent[]> {
  const rows = await tx
    .select()
    .from(consent)
    .where(
      and(eq(consent.titularTipo, titular.titularTipo), eq(consent.titularId, titular.titularId)),
    )
    .orderBy(asc(consent.concedidoEm), asc(consent.finalidade));
  return rows.map(toConsent);
}

/**
 * Pedido de visita e desbloqueio (E11-02, E11-03): chame logo depois de criar o lead, na mesma
 * transação. Marketing só se a pessoa marcou; caixa vazia não revoga um aceite anterior.
 */
export async function recordContactConsents(
  tx: Transaction,
  input: { leadId: string; consentimentos: ContactConsents; ipHash?: string | null },
): Promise<Consent[]> {
  const { marketing, textoVersao } = ContactConsents.parse(input.consentimentos);
  const grant = { titularId: input.leadId, textoVersao, ipHash: input.ipHash };
  const records = [await grantConsent(tx, { ...grant, finalidade: 'contato' })];
  if (marketing) records.push(await grantConsent(tx, { ...grant, finalidade: 'marketing' }));
  return records;
}
