// O WhatsApp da fila de avisos: queda do WhatsMiau (RF-52), limite de taxa (RF-57), sessão caída
// e alerta ao admin (RF-95). O `fetch` é falso: nenhuma mensagem sai da máquina.
import { webhookEvent } from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { Notification, queueMessage } from '@imobiliary/shared/contracts';
import {
  type Buscar,
  canalFalso,
  canalWhatsmiau,
  CloudApiChannel,
  eventoDaSessao,
  FONTE_SESSAO,
} from '@imobiliary/shared/notify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { dependenciasDoAmbiente } from '../src/notify/ambiente';
import { type Dependencias, processarAviso } from '../src/notify/executar';
import { alertaDoWhatsapp } from '../src/notify/whatsapp';
import { avisosDe, criarImobiliaria, type Imobiliaria, pessoa } from './notify-apoio';

let database: TestDatabase;
let jobs: Awaited<ReturnType<typeof connectAs>>;
let org: Imobiliaria;

beforeAll(async () => {
  database = await createTestDatabase();
  jobs = await connectAs(database.url, 'jobs', { max: 8 });
  org = await criarImobiliaria(database.db, 'w');
  await pessoa(database.db, 'admin@exemplo.test', { adminPlataforma: true });
});
afterAll(async () => {
  await jobs?.close();
  await database?.drop();
});

const registro: string[] = [];
beforeEach(async () => {
  registro.length = 0;
  for (const nivel of ['log', 'warn', 'error', 'info'] as const) {
    vi.spyOn(console, nivel).mockImplementation((entrada) => {
      registro.push(JSON.stringify(entrada));
    });
  }
  await database.db.delete(webhookEvent);
});
afterEach(() => vi.restoreAllMocks());

function whatsmiau(status: number, corpo: object = { key: { id: '3EB0ENVIADA' } }) {
  const pedidos: { url: string; headers: Record<string, string>; body: string }[] = [];
  const buscar: Buscar = (url, pedido) => {
    pedidos.push({ url, headers: pedido.headers, body: pedido.body as string });
    const ok = status >= 200 && status < 300;
    return Promise.resolve({ ok, status, json: () => Promise.resolve(corpo) });
  };
  const canal = canalWhatsmiau({ apiKey: 'chave-de-teste', instancia: 'plataforma', buscar });
  return { canal, pedidos };
}

let sequencia = 0;
const leadNovo = () =>
  queueMessage(
    'notify.send',
    {
      destinatario: { tipo: 'usuario', orgId: org.orgId, userId: org.corretor },
      aviso: { modelo: 'lead_novo', leadId: org.leadId, listingId: org.listingId },
    },
    { id: `lead-wa-${++sequencia}`, ocorridoEm: new Date().toISOString() },
  );

function montar(whatsapp: Dependencias['canais']['whatsapp'], extra: Partial<Dependencias> = {}) {
  const email = canalFalso('email');
  const push = canalFalso('push');
  const deps: Dependencias = {
    db: jobs.db,
    canais: { whatsapp, email, push },
    painel: 'https://imobiliary.com.br',
    ...extra,
  };
  return { deps, email, push };
}

const situacao = async (evento: string) =>
  Object.fromEntries(
    (await avisosDe(database.db, evento)).map((l) => [l.canal, [l.status, l.erro]]),
  );

describe('WhatsMiau', () => {
  it('manda o texto curto do número da plataforma e guarda o id da mensagem', async () => {
    const { canal, pedidos } = whatsmiau(201);
    const m = leadNovo();
    await processarAviso(montar(canal).deps, m);
    const [pedido] = pedidos;
    expect(pedido!.url).toBe('https://api.whatsmiau.dev/v2/message/sendText/plataforma');
    expect(pedido!.headers.apikey).toBe('chave-de-teste');
    expect(JSON.parse(pedido!.body)).toMatchObject({ number: '5511988887777' });
    expect(pedido!.body).toContain('Maria Visitante');
    const linhas = await avisosDe(database.db, m.id);
    expect(linhas.find((l) => l.canal === 'whatsapp')!.externoId).toBe('3EB0ENVIADA');
  });

  it('caído: o corretor recebe por e-mail e notificação, e o admin é avisado', async () => {
    const { deps, email, push } = montar(whatsmiau(502).canal);
    const m = leadNovo();
    const desfecho = await processarAviso(deps, m);
    expect(email.enviados).toHaveLength(1);
    expect(push.enviados).toHaveLength(1);
    expect(desfecho.repetirEm).toBe(15);
    expect(await situacao(m.id)).toEqual({
      whatsapp: ['pendente', 'whatsmiau_502'],
      email: ['enviado', null],
      push: ['enviado', null],
    });

    const alerta = alertaDoWhatsapp(desfecho, m)!;
    expect(alerta.dados.destinatario).toEqual({ tipo: 'plataforma' });
    expect(alertaDoWhatsapp(desfecho, leadNovo())!.id).toBe(alerta.id);
    await processarAviso(deps, alerta);
    await processarAviso(deps, alerta);
    expect(email.enviados.map((e) => e.destino.email)).toEqual([
      'corretor-w@exemplo.test',
      'admin@exemplo.test',
    ]);
    expect(registro.join('\n')).not.toMatch(/98888|Maria|chave-de-teste/);
  });

  it('com a sessão recém-caída nem tenta: reservas saem e a fila volta depois', async () => {
    const agora = new Date();
    await database.db.insert(webhookEvent).values({
      fonte: FONTE_SESSAO,
      eventoId: eventoDaSessao(agora, 'close', 'plataforma'),
    });
    const { canal, pedidos } = whatsmiau(201);
    const { deps, email } = montar(canal);
    const m = leadNovo();
    const desfecho = await processarAviso(deps, m);
    expect(pedidos).toHaveLength(0);
    expect(email.enviados).toHaveLength(1);
    expect(desfecho.falhas).toEqual([
      { canal: 'whatsapp', codigo: 'sessao_desconectada', definitiva: false },
    ]);

    // Passada a pausa, tenta de novo (e a reentrega não repete as reservas).
    const depois = new Date(agora.getTime() + 3 * 60_000);
    await processarAviso({ ...deps, agora: () => depois }, m);
    expect(pedidos).toHaveLength(1);
    expect(email.enviados).toHaveLength(1);
  });

  it.each([
    ['do número', { porMinuto: 2, porPessoaPorHora: 10 }],
    ['por pessoa', { porMinuto: 10, porPessoaPorHora: 2 }],
  ])('limite %s: o excedente espera e vai por e-mail', async (_caso, limites) => {
    const { canal, pedidos } = whatsmiau(201);
    const agora = new Date('2026-12-02T15:00:00Z');
    const { deps, email } = montar(canal, { limites, agora: () => agora });
    const desfechos = await Promise.all([1, 2, 3, 4].map(() => processarAviso(deps, leadNovo())));
    expect(pedidos).toHaveLength(2);
    expect(email.enviados).toHaveLength(4);
    const recusados = desfechos.filter((d) => d.falhas.length > 0);
    expect(recusados).toHaveLength(2);
    expect(recusados[0]!.falhas[0]).toMatchObject({ codigo: 'limite_de_taxa' });
    expect(alertaDoWhatsapp(recusados[0]!, leadNovo())).toBeUndefined();
  });
});

describe('ambiente', () => {
  it('sem chaves não há canal; com elas, WhatsMiau', () => {
    expect(dependenciasDoAmbiente({}).canais.whatsapp).toBeUndefined();
    const com = dependenciasDoAmbiente({ WHATSMIAU_API_KEY: 'k', WHATSMIAU_INSTANCE: 'i' });
    expect(com.canais.whatsapp).toBeDefined();
    expect(com.canais.whatsapp).not.toBeInstanceOf(CloudApiChannel);
  });
});

describe('Cloud API (plano B, desligada)', () => {
  const mensagem = {
    chave: 'c',
    assunto: 'a',
    texto: 't',
    curta: 'c',
    link: 'https://imobiliary.com.br/leads',
    push: { titulo: 'Novo contato', texto: 'Linha\n  quebrada', caminho: '/leads' },
  };

  it('envia o modelo aprovado com as três variáveis', async () => {
    const pedidos: { url: string; body: string }[] = [];
    const canal = new CloudApiChannel({
      token: 'token-de-teste',
      numeroId: '123',
      modelo: 'aviso_imobiliary',
      buscar: (url, pedido) => {
        pedidos.push({ url, body: pedido.body as string });
        const json = () => Promise.resolve({ messages: [{ id: 'wamid.1' }] });
        return Promise.resolve({ ok: true, status: 200, json });
      },
    });
    await expect(canal.enviar({ telefone: '11988887777' }, mensagem)).resolves.toEqual({
      resultado: 'enviado',
      externoId: 'wamid.1',
    });
    expect(pedidos[0]!.url).toBe('https://graph.facebook.com/v23.0/123/messages');
    expect(JSON.parse(pedidos[0]!.body)).toMatchObject({
      to: '5511988887777',
      type: 'template',
      template: {
        name: 'aviso_imobiliary',
        components: [
          {
            parameters: [
              { text: 'Novo contato' },
              { text: 'Linha quebrada' },
              { text: 'https://imobiliary.com.br/leads' },
            ],
          },
        ],
      },
    });
  });

  it('falha sem dado pessoal', async () => {
    const canal = new CloudApiChannel({
      token: 't',
      numeroId: '1',
      modelo: 'm',
      buscar: () => Promise.resolve({ ok: false, status: 429, json: () => Promise.resolve({}) }),
    });
    await expect(canal.enviar({ telefone: '11988887777' }, mensagem)).rejects.toMatchObject({
      codigo: 'cloud_api_429',
      temporaria: true,
    });
  });
});

describe('contrato', () => {
  it('o alerta é um aviso válido', () => {
    expect(
      Notification.safeParse({
        destinatario: { tipo: 'plataforma' },
        aviso: { modelo: 'whatsapp_desconectado', desde: '2026-12-02T12:00:00Z' },
      }).success,
    ).toBe(true);
  });
});
