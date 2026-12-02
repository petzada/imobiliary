// `notifications.preferences` (E11-04) sobre um banco temporário, com os logins dos papéis: cada
// pessoa muda só os próprios avisos, e o opt-in do WhatsApp fica registrado.
import { consent, user } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { preferencias } from '../src/server/notifications/preferencias';
import { comoMembro } from '../src/server/org/acesso';
import { criarOrganizacao } from '../src/server/org/contas';
import { contaLogada, montarAuth } from './auth-apoio';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });
vi.spyOn(console, 'info').mockImplementation(() => undefined);

let database: TestDatabase;
let loginAuth: Awaited<ReturnType<typeof connectAs>>;
let loginApp: Awaited<ReturnType<typeof connectAs>>;
let ambiente: ReturnType<typeof montarAuth>;
let marina: Awaited<ReturnType<typeof contaLogada>>;
let joao: Awaited<ReturnType<typeof contaLogada>>;

const de = (pessoa: typeof marina) => ({
  auth: ambiente.auth,
  authDb: loginAuth.db,
  db: loginApp.db,
  headers: pessoa.nav.headers(),
});

beforeAll(async () => {
  database = await createTestDatabase();
  [loginAuth, loginApp] = await Promise.all([
    connectAs(database.url, 'auth'),
    connectAs(database.url, 'app'),
  ]);
  ambiente = montarAuth(loginAuth.db);
  marina = await contaLogada(ambiente, 'marina@exemplo.test');
  joao = await contaLogada(ambiente, 'joao@exemplo.test');
  for (const [pessoa, nome] of [
    [marina, 'Marina'],
    [joao, 'João'],
  ] as const) {
    await criarOrganizacao(de(pessoa), {
      tipo: 'autonomo',
      nome,
      creciNumero: '12345',
      creciUf: 'SP',
    });
  }
});
afterAll(async () => {
  await Promise.all([loginAuth?.close(), loginApp?.close()]);
  await database?.drop();
});

const chamar = (pessoa: typeof marina, entrada: unknown) =>
  comoMembro(de(pessoa), 'notifications.preferences', entrada, preferencias);

const registros = (titularId: string) =>
  database.db.select().from(consent).where(eq(consent.titularId, titularId));

const padrao = { whatsapp: false, email: true, push: true, resumoDiario: false };

async function idDe(email: string) {
  const [conta] = await database.db.select().from(user).where(eq(user.email, email));
  return conta!.id;
}

describe('preferências de aviso', () => {
  it('lê o padrão: WhatsApp desligado', async () => {
    await expect(chamar(marina, {})).resolves.toEqual(padrao);
  });

  it('ligar o WhatsApp registra o consentimento; desligar revoga', async () => {
    const id = await idDe('marina@exemplo.test');
    await expect(chamar(marina, { alterar: { whatsapp: true } })).resolves.toEqual({
      ...padrao,
      whatsapp: true,
    });
    await chamar(marina, { alterar: { whatsapp: true } });
    expect(await registros(id)).toMatchObject([
      { finalidade: 'aviso_whatsapp', textoVersao: 'v1', revogadoEm: null },
    ]);

    await chamar(marina, { alterar: { whatsapp: false } });
    const [revogado] = await registros(id);
    expect(revogado!.revogadoEm).toBeInstanceOf(Date);
    await expect(chamar(marina, {})).resolves.toEqual(padrao);
  });

  it('muda os outros canais sem tocar nos de outra pessoa', async () => {
    await chamar(marina, { alterar: { push: false, resumoDiario: true } });
    await chamar(marina, { alterar: { email: false } });
    await expect(chamar(marina, {})).resolves.toEqual({
      whatsapp: false,
      email: false,
      push: false,
      resumoDiario: true,
    });
    await expect(chamar(joao, {})).resolves.toEqual(padrao);
    expect(await registros(await idDe('joao@exemplo.test'))).toHaveLength(0);
  });

  it('recusa campo de fora do contrato', async () => {
    await expect(chamar(joao, { alterar: { sms: true } })).rejects.toMatchObject({
      body: { code: 'validacao' },
    });
  });
});
