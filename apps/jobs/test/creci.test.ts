// Alerta de CRECI parado há mais de 1 dia útil (E16-01), num banco temporário e com o login do
// papel de jobs (RLS).
import { auditLog, creciReview, organization, user } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { QueueMessage } from '@imobiliary/shared/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { alertarCreciAtrasado } from '../src/creci';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });

let database: TestDatabase;
let login: Awaited<ReturnType<typeof connectAs>>;

// Segunda, 30/11/2026, 10h em São Paulo; o prazo vence na terça às 10h.
const ENTRADA = new Date('2026-11-30T13:00:00Z');
const NO_PRAZO = new Date('2026-12-01T12:00:00Z');
const ATRASADO = new Date('2026-12-01T14:00:00Z');

const conta = (id: string, extra: Partial<typeof organization.$inferInsert> = {}) => ({
  id,
  nome: id,
  slug: id,
  creciNumero: '12345',
  creciUf: 'SP',
  creciTipo: 'F' as const,
  criadoEm: ENTRADA,
  ...extra,
});

beforeAll(async () => {
  database = await createTestDatabase();
  login = await connectAs(database.url, 'jobs');
  await database.db.insert(user).values({ id: 'revisor', nome: 'R', email: 'r@exemplo.test' });
  await database.db
    .insert(organization)
    .values([
      conta('org-parada'),
      conta('org-recusada'),
      conta('org-aprovada', { creciValidadoEm: ENTRADA, statusConta: 'teste' }),
      conta('org-nova', { criadoEm: ATRASADO }),
      conta('org-sem-creci', { creciNumero: null }),
    ]);
  await database.db.insert(creciReview).values({
    orgId: 'org-recusada',
    revisorId: 'revisor',
    decisao: 'recusado',
    motivo: 'x',
    criadoEm: NO_PRAZO,
  });
});

afterAll(async () => {
  await login?.close();
  await database?.drop();
});

const mensagens: QueueMessage[] = [];
const publicar = (m: QueueMessage) => {
  mensagens.push(QueueMessage.parse(m));
  return Promise.resolve();
};
const conferir = (agora: Date) => alertarCreciAtrasado(login.db, publicar, agora);
const avisadas = () =>
  mensagens.map((m) =>
    m.tipo === 'notify.send' && m.dados.aviso.modelo === 'creci_atrasado'
      ? m.dados.aviso.orgId
      : m.tipo,
  );

describe('alerta de CRECI parado', () => {
  it('dentro do prazo não avisa', async () => {
    expect(await conferir(NO_PRAZO)).toBe(0);
  });

  it('fila de avisos fora do ar: tenta de novo, com o mesmo id', async () => {
    const tentadas: string[] = [];
    await expect(
      alertarCreciAtrasado(
        login.db,
        (m) => {
          tentadas.push(m.id);
          return Promise.reject(new Error('fora'));
        },
        ATRASADO,
      ),
    ).rejects.toThrow('fora');
    expect(await conferir(ATRASADO)).toBe(1);
    expect(mensagens[0]!.id).toBe(tentadas[0]);
    expect(mensagens[0]).toMatchObject({
      dados: { destinatario: { tipo: 'plataforma' } },
    });
    expect(avisadas()).toEqual(['org-parada']);
  });

  it('avisa uma vez por envio; o reenvio atrasado avisa de novo', async () => {
    expect(await conferir(ATRASADO)).toBe(0);

    // Recusada que reenviou volta à fila, com prazo contado do reenvio.
    await database.db.insert(auditLog).values({
      orgId: 'org-recusada',
      acao: 'org.creci_enviado',
      criadoEm: ATRASADO,
    });
    expect(await conferir(ATRASADO)).toBe(0);
    mensagens.length = 0;
    const muitoDepois = new Date('2026-12-09T12:00:00Z');
    expect(await conferir(muitoDepois)).toBe(2);
    expect(avisadas().sort()).toEqual(['org-nova', 'org-recusada']);

    await database.db
      .update(organization)
      .set({ creciValidadoEm: muitoDepois })
      .where(eq(organization.id, 'org-nova'));
    expect(await conferir(muitoDepois)).toBe(0);
  });
});
