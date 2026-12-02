// Consentimento (E18-01, RNF-31), com logins de verdade: rastro por lead, revogação e prova que
// nenhum papel da aplicação reescreve.
import { CURRENT_CONSENT_VERSION, consentText, hashIp } from '@imobiliary/shared/consent';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  grantConsent,
  listConsents,
  recordContactConsents,
  revokeConsent,
  withJob,
  withOrg,
  withUser,
  type Transaction,
} from '../src';
import * as schema from '../src/schema';
import { connectAs, createTestDatabase, type TestDatabase } from '../src/testing';
import { seedOrg, type SeededOrg } from './fixtures';

type Login = Awaited<ReturnType<typeof connectAs>>;

const IP = '203.0.113.7';
const versao = CURRENT_CONSENT_VERSION.contato;

let owner: TestDatabase;
let app: Login;
let jobs: Login;
let a: SeededOrg;
let b: SeededOrg;
let ipHash: string;

beforeAll(async () => {
  owner = await createTestDatabase();
  [app, jobs] = await Promise.all([connectAs(owner.url, 'app'), connectAs(owner.url, 'jobs')]);
  a = await seedOrg(owner.db, 'a');
  b = await seedOrg(owner.db, 'b');
  ipHash = (await hashIp(IP, 'sal-de-teste-com-32-caracteres!!'))!;
});
afterAll(async () => {
  await Promise.all([app?.close(), jobs?.close()]);
  await owner?.drop();
});

const asA = <T>(run: (tx: Transaction) => Promise<T>) =>
  withOrg(app.db, { orgId: a.orgId, userId: a.userId }, run);

/** Código do erro do Postgres. */
async function sqlState(run: Promise<unknown>) {
  try {
    await run;
  } catch (error) {
    return (((error as Error).cause ?? error) as { code?: string }).code;
  }
  return 'passou';
}

async function newLead(tx: Transaction) {
  const [row] = await tx
    .insert(schema.lead)
    .values({
      orgId: a.orgId,
      listingId: a.listingId,
      origem: 'visita',
      nome: 'Visitante',
      telefone: '11900000009',
    })
    .returning();
  return row!.id;
}

const leadRow = async (id: string) =>
  (await owner.db.select().from(schema.lead).where(eq(schema.lead.id, id)))[0]!;
const history = (titularId: string) =>
  asA((tx) => listConsents(tx, { titularTipo: 'lead', titularId }));

describe('consentimento do lead', () => {
  it('cada lead fica rastreável: finalidade, versão, texto, data e ip_hash', async () => {
    const before = Date.now() - 60_000;
    const leadId = await asA(async (tx) => {
      const id = await newLead(tx);
      await recordContactConsents(tx, {
        leadId: id,
        consentimentos: { contato: true, marketing: false, textoVersao: versao },
        ipHash,
      });
      return id;
    });

    const records = await history(leadId);
    expect(records).toMatchObject([
      { titularTipo: 'lead', titularId: leadId, finalidade: 'contato', textoVersao: versao },
    ]);
    expect(records[0]!.revogadoEm).toBeNull();
    expect(Date.parse(records[0]!.concedidoEm)).toBeGreaterThan(before);
    expect(records[0]).not.toHaveProperty('ipHash');
    expect(consentText('contato', records[0]!.textoVersao)).toContain('Autorizo');
    expect(await leadRow(leadId)).toMatchObject({
      consentimentoTextoVersao: versao,
      consentimentoMarketing: false,
      ipHash,
    });
    const { rows } = await owner.pool.query<{ linha: string; org_id: string; ip_hash: string }>(
      'SELECT org_id, ip_hash, to_jsonb(c)::text AS linha FROM consent c WHERE titular_id = $1',
      [leadId],
    );
    expect(rows).toMatchObject([{ org_id: a.orgId, ip_hash: ipHash }]);
    expect(rows[0]!.linha).not.toContain(IP);
  });

  it('marketing é um registro à parte, revogável sem mexer no contato', async () => {
    const consentimentos = { contato: true as const, marketing: true, textoVersao: versao };
    const leadId = await asA(async (tx) => {
      const id = await newLead(tx);
      await recordContactConsents(tx, { leadId: id, consentimentos, ipHash });
      // Reenvio do mesmo formulário, e depois sem marcar o marketing: nada muda.
      await recordContactConsents(tx, { leadId: id, consentimentos, ipHash });
      await recordContactConsents(tx, {
        leadId: id,
        consentimentos: { ...consentimentos, marketing: false },
      });
      return id;
    });
    expect((await history(leadId)).map((r) => r.finalidade)).toEqual(['contato', 'marketing']);
    expect(await leadRow(leadId)).toMatchObject({ consentimentoMarketing: true });

    const ref = { finalidade: 'marketing' as const, titularId: leadId };
    expect(await asA((tx) => revokeConsent(tx, ref))).toBe(1);
    expect(await asA((tx) => revokeConsent(tx, ref))).toBe(0);
    const [contato, marketing] = await history(leadId);
    expect(contato!.revogadoEm).toBeNull();
    expect(marketing!.revogadoEm).not.toBeNull();
    expect(await leadRow(leadId)).toMatchObject({
      consentimentoMarketing: false,
      consentimentoTextoVersao: versao,
    });
  });

  it('recusa versão desconhecida, IP em claro e lead de outra organização', async () => {
    const grant = { finalidade: 'contato' as const, titularId: a.leadId, textoVersao: versao };
    const count = async () => (await owner.db.select().from(schema.consent)).length;
    const total = await count();
    await expect(asA((tx) => grantConsent(tx, { ...grant, textoVersao: 'v999' }))).rejects.toThrow(
      /Versão de texto desconhecida/,
    );
    await expect(asA((tx) => grantConsent(tx, { ...grant, ipHash: IP }))).rejects.toThrow(
      /^ipHash inválido: use hashIp\.$/,
    );
    await expect(asA((tx) => grantConsent(tx, { ...grant, titularId: b.leadId }))).rejects.toThrow(
      /Lead não encontrado/,
    );
    expect(await count()).toBe(total);
    // Mesmo por fora do serviço, o banco não guarda IP.
    const raw = asA((tx) =>
      tx.insert(schema.consent).values({
        orgId: a.orgId,
        titularTipo: 'lead',
        titularId: a.leadId,
        finalidade: 'contato',
        textoVersao: versao,
        ipHash: IP,
      }),
    );
    expect(await sqlState(raw)).toBe('23514');
  });
});

describe('aceites do corretor e da organização', () => {
  it('termos e aviso no WhatsApp valem antes de existir organização', async () => {
    const asUser = <T>(run: (tx: Transaction) => Promise<T>) => withUser(app.db, a.userId, run);
    const optin = async () =>
      (await owner.db.select().from(schema.user).where(eq(schema.user.id, a.userId)))[0]!
        .avisoWhatsappOptin;
    await asUser(async (tx) => {
      for (const finalidade of ['termos', 'aviso_whatsapp'] as const) {
        await grantConsent(tx, { finalidade, titularId: a.userId, textoVersao: 'v1', ipHash });
      }
    });
    expect(await optin()).toBe(true);
    await asUser((tx) => revokeConsent(tx, { finalidade: 'aviso_whatsapp', titularId: a.userId }));
    expect(await optin()).toBe(false);
    const records = await asUser((tx) =>
      listConsents(tx, { titularTipo: 'usuario', titularId: a.userId }),
    );
    expect(records.map((r) => [r.finalidade, r.revogadoEm === null]).sort()).toEqual([
      ['aviso_whatsapp', false],
      ['termos', true],
    ]);
    const other = asUser((tx) =>
      grantConsent(tx, { finalidade: 'termos', titularId: b.userId, textoVersao: 'v1' }),
    );
    expect(await sqlState(other)).toBe('42501');
  });

  it('o DPA é da organização do contexto', async () => {
    const accept = (titularId: string) =>
      asA((tx) => grantConsent(tx, { finalidade: 'dpa', titularId, textoVersao: 'v1', ipHash }));
    expect(await accept(a.orgId)).toMatchObject({ titularTipo: 'org', titularId: a.orgId });
    expect(await sqlState(accept(b.orgId))).toBe('42501');
  });
});

describe('prova', () => {
  it.each([
    ['trocar a versão', `texto_versao = 'v2'`],
    ['trocar a data', `concedido_em = now() - interval '1 year'`],
    ['trocar o titular', `titular_id = 'outro'`],
    ['trocar o ip_hash', `ip_hash = repeat('0', 64)`],
    ['desfazer a revogação', `revogado_em = NULL`],
  ])('nem a aplicação nem os jobs conseguem %s', async (_, change) => {
    const [row] = await owner.db
      .insert(schema.consent)
      .values({
        orgId: a.orgId,
        titularTipo: 'lead',
        titularId: a.leadId,
        finalidade: 'contato',
        textoVersao: versao,
        revogadoEm: new Date(),
      })
      .returning();
    const update = sql.raw(`UPDATE consent SET ${change} WHERE id = '${row!.id}'`);
    expect(await sqlState(asA((tx) => tx.execute(update)))).toBe('42501');
    expect(await sqlState(withJob(jobs.db, { orgId: a.orgId }, (tx) => tx.execute(update)))).toBe(
      '42501',
    );
  });

  it('a data é a do banco, nada nasce revogado e a anonimização apaga o ip_hash', async () => {
    const values = {
      orgId: a.orgId,
      titularTipo: 'lead' as const,
      titularId: a.leadId,
      finalidade: 'contato' as const,
      textoVersao: versao,
      ipHash,
    };
    const old = new Date('2020-01-01T00:00:00Z');
    const [row] = await asA((tx) =>
      tx
        .insert(schema.consent)
        .values({ ...values, concedidoEm: old })
        .returning(),
    );
    expect(row!.concedidoEm.getFullYear()).toBeGreaterThan(2020);
    const born = asA((tx) => tx.insert(schema.consent).values({ ...values, revogadoEm: old }));
    expect(await sqlState(born)).toBe('42501');

    const [cleared] = await withJob(jobs.db, { orgId: a.orgId }, (tx) =>
      tx
        .update(schema.consent)
        .set({ ipHash: null })
        .where(eq(schema.consent.id, row!.id))
        .returning(),
    );
    expect(cleared!.ipHash).toBeNull();
  });
});
