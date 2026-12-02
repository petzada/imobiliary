// O tempo da resposta não pode dizer se a conta existe: o envio do e-mail (Resend, centenas de
// milissegundos) só acontece para conta existente, então ele sai depois da resposta.
import { randomBytes } from 'node:crypto';

import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { criarAuth, type Auth } from '../src/server/auth/auth';
import { captchaFalso } from '../src/server/auth/captcha';
import type { Email } from '../src/server/auth/email';
import { BASE, navegador, novaSenhaAleatoria } from './auth-apoio';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 });

let database: TestDatabase;
let login: Awaited<ReturnType<typeof connectAs>>;
beforeAll(async () => {
  database = await createTestDatabase();
  login = await connectAs(database.url, 'auth');
});
afterAll(async () => {
  await login?.close();
  await database?.drop();
});

/** Provedor de e-mail que só responde quando liberado; as tarefas de fundo ficam guardadas. */
function ambienteLento() {
  const caixa: Email[] = [];
  let liberar = () => undefined as void;
  const liberado = new Promise<void>((ok) => (liberar = ok));
  const tarefas: Promise<unknown>[] = [];
  const auth: Auth = criarAuth({
    db: login.db,
    segredo: randomBytes(32).toString('base64url'),
    baseURL: BASE,
    captcha: captchaFalso,
    mailer: { enviar: (email) => liberado.then(() => void caixa.push(email)) },
    emSegundoPlano: (tarefa) => void tarefas.push(tarefa),
  });
  return { auth, caixa, tarefas, liberar };
}

/**
 * Responde antes do e-mail sair? `null` se ficou esperando o provedor, que só responde quando
 * liberado: o prazo é folgado (banco remoto, máquina carregada) e só é gasto quando há defeito.
 */
const semEsperar = <T>(pedido: Promise<T>) => {
  let prazo: NodeJS.Timeout | undefined;
  const estouro = new Promise<null>((ok) => (prazo = setTimeout(() => ok(null), 60_000)));
  return Promise.race([pedido, estouro]).finally(() => clearTimeout(prazo));
};

describe('enumeração de contas pelo tempo de resposta', () => {
  it('link de entrada, nova senha e confirmação respondem sem esperar o envio', async () => {
    const { auth, caixa, tarefas, liberar } = ambienteLento();
    const email = 'existe@exemplo.test';
    const nav = navegador(auth);
    const cadastro = await semEsperar(
      nav.pedir('/sign-up/email', { name: 'Pessoa Teste', email, password: novaSenhaAleatoria() }),
    );
    expect(cadastro?.status).toBe(200);

    for (const alvo of [email, 'nao-existe@exemplo.test']) {
      const pedidos = [
        nav.pedir('/sign-in/magic-link', { email: alvo }),
        nav.pedir('/request-password-reset', { email: alvo }),
        nav.pedir('/send-verification-email', { email: alvo }),
      ];
      for (const resposta of await Promise.all(pedidos.map(semEsperar))) {
        expect(resposta?.status, alvo).toBe(200);
      }
    }

    // Os e-mails saem depois, e só para quem tem conta.
    expect(caixa).toEqual([]);
    liberar();
    await Promise.all(tarefas);
    expect(caixa.map((e) => e.para)).toEqual(Array(4).fill(email));
    expect(caixa.map((e) => e.assunto).sort()).toEqual([
      'Confirme seu e-mail',
      'Confirme seu e-mail',
      'Crie uma nova senha',
      'Entre na conta',
    ]);
  });

  it('falha do provedor não muda a resposta nem vaza para o log', async () => {
    const erros = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const tarefas: Promise<unknown>[] = [];
    const auth = criarAuth({
      db: login.db,
      segredo: randomBytes(32).toString('base64url'),
      baseURL: BASE,
      captcha: captchaFalso,
      mailer: { enviar: () => Promise.reject(new Error('Resend respondeu 500 para x@y.test')) },
      emSegundoPlano: (tarefa) => void tarefas.push(tarefa),
    });
    const nav = navegador(auth);
    await nav.pedir('/sign-up/email', {
      name: 'Pessoa Teste',
      email: 'falha@exemplo.test',
      password: novaSenhaAleatoria(),
    });
    const resposta = await nav.pedir('/sign-in/magic-link', { email: 'falha@exemplo.test' });
    expect(resposta.status).toBe(200);
    await Promise.allSettled(tarefas);
    expect(tarefas.length).toBeGreaterThan(0);
    const registros = erros.mock.calls.flat().map(String).join('\n');
    expect(registros).not.toMatch(/@/);
    erros.mockRestore();
  });
});
