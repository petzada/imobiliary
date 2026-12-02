// Webhook do WhatsMiau (E11-04): o código com um banco temporário e o login do papel da
// aplicação, e a rota no Worker construído.
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';

import { webhookEvent } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { type QueueMessage, WEBHOOKS, WHATSMIAU_SECRET_HEADER } from '@imobiliary/shared/contracts';
import { FONTE_ENTREGA, FONTE_SESSAO } from '@imobiliary/shared/notify';
import { eq } from 'drizzle-orm';
import { createTestHarness } from 'wrangler';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { HYPERDRIVE_VAR } from '../../../scripts/local-env.mjs';
import { atenderWhatsmiau, lerSessaoDoWhatsapp } from '../src/server/notifications/whatsmiau';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });

const segredo = randomBytes(24).toString('base64url');
const raiz = join(import.meta.dirname, '..');
const servidor = createTestHarness({
  root: raiz,
  workers: [
    { configPath: 'dist/server/wrangler.json', vars: { WHATSMIAU_WEBHOOK_SECRET: segredo } },
  ],
});

let database: TestDatabase;
let app: Awaited<ReturnType<typeof connectAs>>;
const publicadas: QueueMessage[] = [];

beforeAll(async () => {
  database = await createTestDatabase();
  app = await connectAs(database.url, 'app');
  process.env[HYPERDRIVE_VAR] = app.url;
  await servidor.listen();
});
afterAll(async () => {
  await servidor.close();
  delete process.env[HYPERDRIVE_VAR];
  await app?.close();
  await database?.drop();
});
beforeEach(async () => {
  publicadas.length = 0;
  await database.db.delete(webhookEvent);
});

const conexao = (state: string, quando: string) => ({
  event: 'connection.update',
  instance: 'plataforma',
  date_time: quando,
  data: { state },
});

function chamar(corpo: unknown, opcoes: { header?: string | null; agora?: string } = {}) {
  const { header = segredo, agora = '2026-12-02T12:00:00Z' } = opcoes;
  const headers: Record<string, string> = {};
  if (header !== null) headers[WHATSMIAU_SECRET_HEADER] = header;
  const request = new Request('http://localhost/api/webhooks/whatsmiau', {
    method: 'POST',
    headers,
    body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
  });
  return atenderWhatsmiau(request, {
    segredo,
    instancia: 'plataforma',
    comBanco: (usar) => usar(app.db),
    publicar: (mensagem) => Promise.resolve(publicadas.push(mensagem)),
    agora: () => new Date(agora),
  });
}

const gravados = (fonte: string) =>
  database.db.select().from(webhookEvent).where(eq(webhookEvent.fonte, fonte));

describe('autenticação por segredo em header', () => {
  it.each([null, '', 'errado', `${segredo}x`, segredo.slice(0, -1)])(
    'recusa o header %j sem tocar no banco',
    async (header) => {
      const resposta = await chamar(conexao('close', '2026-12-02T12:00:00Z'), { header });
      expect(resposta.status).toBe(401);
      expect(await gravados(FONTE_SESSAO)).toHaveLength(0);
      expect(publicadas).toHaveLength(0);
    },
  );

  it('sem segredo configurado fica fechado', async () => {
    const request = new Request('http://localhost/x', { method: 'POST', body: '{}' });
    const resposta = await atenderWhatsmiau(request, {
      segredo: undefined,
      comBanco: () => Promise.reject(new Error('não devia abrir')),
      publicar: () => Promise.resolve(),
    });
    expect(resposta.status).toBe(503);
  });

  it('recusa corpo fora do contrato', async () => {
    for (const corpo of ['nada', { event: 'connection.update' }, conexao('x', 'y')]) {
      expect((await chamar(corpo)).status).toBe(400);
    }
  });
});

describe('sessão', () => {
  it('queda avisa o admin uma vez e a situação fica para o painel', async () => {
    await chamar(conexao('open', '2026-12-02T11:55:00Z'), { agora: '2026-12-02T11:55:00Z' });
    expect(publicadas).toHaveLength(0);

    const queda = conexao('close', '2026-12-02T12:00:00Z');
    await chamar(queda);
    await chamar(queda);
    await chamar(conexao('close', '2026-12-02T12:01:00Z'), { agora: '2026-12-02T12:01:00Z' });
    expect(publicadas).toMatchObject([
      {
        id: 'whatsapp-fora-2026120212',
        tipo: 'notify.send',
        dados: {
          destinatario: { tipo: 'plataforma' },
          aviso: { modelo: 'whatsapp_desconectado', desde: '2026-12-02T12:00:00.000Z' },
        },
      },
    ]);
    expect(await gravados(FONTE_SESSAO)).toHaveLength(3);
    await expect(lerSessaoDoWhatsapp(app.db)).resolves.toEqual({
      estado: 'desconectado',
      desde: '2026-12-02T12:00:00.000Z',
    });
  });

  it('evento de outra instância é ignorado', async () => {
    const resposta = await chamar({ ...conexao('close', ''), instance: 'outra' });
    expect(resposta.status).toBe(200);
    expect(await gravados(FONTE_SESSAO)).toHaveLength(0);
    await expect(lerSessaoDoWhatsapp(app.db)).resolves.toBeNull();
  });

  it('confirmação de entrega guarda só o id e a situação', async () => {
    const corpo = {
      event: 'messages.update',
      instance: 'plataforma',
      data: { keyId: '3EB0ABC', status: 'DELIVERY_ACK', remoteJid: '5511988887777@s.whatsapp.net' },
    };
    await chamar(corpo);
    await chamar(corpo);
    const linhas = await gravados(FONTE_ENTREGA);
    expect(linhas.map((l) => l.eventoId)).toEqual(['3EB0ABC|DELIVERY_ACK']);
    expect(JSON.stringify(linhas)).not.toContain('98888');
  });
});

describe('rota no Worker', () => {
  it('exige o segredo e grava o estado pelo login da aplicação', async () => {
    const init = (header?: string) => ({
      method: 'POST',
      headers: header ? { [WHATSMIAU_SECRET_HEADER]: header } : undefined,
      body: JSON.stringify(conexao('close', new Date().toISOString())),
    });
    const caminho = WEBHOOKS.whatsmiau.path;
    expect((await servidor.fetch(caminho, init())).status).toBe(401);
    expect((await servidor.fetch(caminho, init('segredo-errado-qualquer'))).status).toBe(401);
    const resposta = await servidor.fetch(caminho, init(segredo));
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ ok: true });
    expect(await gravados(FONTE_SESSAO)).toHaveLength(1);
  });
});
