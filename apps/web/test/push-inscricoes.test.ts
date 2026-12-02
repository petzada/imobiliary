// Inscrições de Web Push (E09-05) sobre um banco temporário, com os logins dos papéis: o RLS
// vale, e cada pessoa só alcança os próprios aparelhos.
import { pushSubscription } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { comoMembro } from '../src/server/org/acesso';
import { criarOrganizacao } from '../src/server/org/contas';
import { cancelar, inscrever, LIMITE_DE_APARELHOS } from '../src/server/notifications/inscricoes';
import { contaLogada, montarAuth } from './auth-apoio';
import { criarAparelho } from './push-apoio';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });
vi.spyOn(console, 'info').mockImplementation(() => undefined);

let database: TestDatabase;
let loginAuth: Awaited<ReturnType<typeof connectAs>>;
let loginApp: Awaited<ReturnType<typeof connectAs>>;
let ambiente: ReturnType<typeof montarAuth>;
let marina: Awaited<ReturnType<typeof contaLogada>>;
let joao: Awaited<ReturnType<typeof contaLogada>>;

type Pessoa = typeof marina;

const de = (pessoa: Pessoa) => ({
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

const novo = (nome: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${nome}`,
  chaves: criarAparelho().chaves,
});

const ligar = (pessoa: Pessoa, entrada: unknown) =>
  comoMembro(de(pessoa), 'notifications.subscribePush', entrada, (c, e) => inscrever(c, e));

const desligar = (pessoa: Pessoa, endpoint: string) =>
  comoMembro(de(pessoa), 'notifications.unsubscribePush', { endpoint }, cancelar);

/** Pelo dono do banco, para ver tudo. */
const linhas = (userId: string) =>
  database.db.select().from(pushSubscription).where(eq(pushSubscription.userId, userId));

describe('inscrição do aparelho', () => {
  const aparelho = novo('celular');

  it('grava para quem está na sessão e atualiza as chaves sem duplicar', async () => {
    expect(await ligar(marina, aparelho)).toEqual({ ok: true });
    const trocadas = { ...aparelho, chaves: criarAparelho().chaves };
    await ligar(marina, trocadas);
    const gravadas = await linhas(marina.userId);
    expect(gravadas).toHaveLength(1);
    expect(gravadas[0]).toMatchObject(trocadas);
  });

  it('outra conta não toma nem apaga o aparelho', async () => {
    await expect(ligar(joao, aparelho)).rejects.toMatchObject({ body: { code: 'conflito' } });
    expect(await desligar(joao, aparelho.endpoint)).toEqual({ ok: true });
    expect(await linhas(joao.userId)).toEqual([]);
    expect(await linhas(marina.userId)).toHaveLength(1);
  });

  it('recusa endereço fora dos serviços de push, chaves tortas e campo a mais', async () => {
    const invalida = { body: { code: 'validacao' } };
    const base = novo('recusado');
    for (const entrada of [
      { ...base, endpoint: 'https://exemplo.com/x' },
      { ...base, endpoint: 'http://127.0.0.1:1/x' },
      { ...base, chaves: { ...base.chaves, p256dh: 'curta' } },
      { ...base, chaves: { ...base.chaves, auth: '***' } },
      { ...base, userId: marina.userId },
    ]) {
      await expect(ligar(joao, entrada)).rejects.toMatchObject(invalida);
    }
    expect(await linhas(joao.userId)).toEqual([]);
  });

  it('sem sessão não grava', async () => {
    const anonimo = { ...de(marina), headers: new Headers() };
    await expect(
      comoMembro(anonimo, 'notifications.subscribePush', novo('anonimo'), (c, e) =>
        inscrever(c, e),
      ),
    ).rejects.toMatchObject({ body: { code: 'nao_autenticado' } });
  });

  it(`guarda no máximo ${LIMITE_DE_APARELHOS} aparelhos, saindo os mais antigos`, async () => {
    for (let i = 0; i <= LIMITE_DE_APARELHOS; i++) await ligar(joao, novo(`aparelho-${i}`));
    const restantes = (await linhas(joao.userId)).map((l) => l.endpoint.split('/').at(-1));
    expect(restantes).toHaveLength(LIMITE_DE_APARELHOS);
    expect(restantes).not.toContain('aparelho-0');
  });

  it('cancela o próprio', async () => {
    await desligar(marina, aparelho.endpoint);
    expect(await linhas(marina.userId)).toEqual([]);
  });
});
