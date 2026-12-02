// O consumidor de `notify.send` num banco temporário, com o login do papel de jobs (RLS) e canais
// falsos: nada sai da máquina.
import * as schema from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { type Notification, queueMessage } from '@imobiliary/shared/contracts';
import { canalFalso, type Entrega, FalhaDeEnvio } from '@imobiliary/shared/notify';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Canais, processarAviso } from '../src/notify/executar';
import { MAX_TENTATIVAS } from '../src/notify/registro';
import {
  aparelhosDe,
  avisosDe,
  criarImobiliaria,
  type Imobiliaria,
  inscrever,
  pessoa,
  VISITANTE,
} from './notify-apoio';

let database: TestDatabase;
let jobs: Awaited<ReturnType<typeof connectAs>>;
let org: Imobiliaria;
let outra: Imobiliaria;
let admin: string;

beforeAll(async () => {
  database = await createTestDatabase();
  jobs = await connectAs(database.url, 'jobs', { max: 8 });
  org = await criarImobiliaria(database.db, 'a');
  outra = await criarImobiliaria(database.db, 'b');
  admin = await pessoa(database.db, 'admin@exemplo.test', { adminPlataforma: true });
});
afterAll(async () => {
  await jobs?.close();
  await database?.drop();
});

const registro: string[] = [];
beforeEach(() => {
  registro.length = 0;
  for (const nivel of ['log', 'warn', 'error', 'info'] as const) {
    vi.spyOn(console, nivel).mockImplementation((entrada) => {
      registro.push(JSON.stringify(entrada));
    });
  }
});
afterEach(() => vi.restoreAllMocks());

type Resposta = () => Entrega | Promise<Entrega>;
const enviado: Resposta = () => ({ resultado: 'enviado' });
const falha =
  (codigo: string, temporaria: boolean): Resposta =>
  () => {
    throw new FalhaDeEnvio(codigo, temporaria);
  };

function canais(respostas: { whatsapp?: Resposta; email?: Resposta; push?: Resposta } = {}) {
  const whatsapp = canalFalso('whatsapp', respostas.whatsapp ?? enviado);
  const email = canalFalso('email', respostas.email ?? enviado);
  const push = canalFalso('push', respostas.push ?? enviado);
  return { whatsapp, email, push } satisfies Canais;
}

let sequencia = 0;
const mensagem = (dados: Notification) =>
  queueMessage('notify.send', dados, {
    id: `evento-${++sequencia}`,
    ocorridoEm: new Date().toISOString(),
  });

const leadNovo = (de: Imobiliaria = org) =>
  mensagem({
    destinatario: { tipo: 'usuario', orgId: de.orgId, userId: de.corretor },
    aviso: { modelo: 'lead_novo', leadId: de.leadId, listingId: de.listingId },
  });

const processar = (usados: Canais, m: ReturnType<typeof mensagem>, agora?: Date) =>
  processarAviso(
    {
      db: jobs.db,
      canais: usados,
      painel: 'https://imobiliary.com.br',
      ...(agora && { agora: () => agora }),
    },
    m,
  );

const situacao = async (evento: string) =>
  Object.fromEntries(
    (await avisosDe(database.db, evento)).map((linha) => [linha.canal, linha.status]),
  );

const preferir = (userId: string, valores: Partial<typeof schema.user.$inferInsert>) =>
  database.db.update(schema.user).set(valores).where(eq(schema.user.id, userId));

describe('aviso de lead', () => {
  it('sai pelos três canais, registra quem recebeu e não repete na reentrega', async () => {
    const usados = canais();
    const m = leadNovo();
    const inicio = Date.now();
    await expect(processar(usados, m)).resolves.toEqual({ enviados: 3, falhas: [] });

    expect(usados.whatsapp.enviados[0]!.destino).toEqual({ telefone: '11988887777' });
    expect(usados.email.enviados[0]!.destino).toEqual({ email: 'corretor-a@exemplo.test' });
    const { curta } = usados.whatsapp.enviados[0]!.mensagem;
    expect(curta).toContain(VISITANTE.nome);
    expect(curta).toContain('Casa na Vila Assunção');
    expect(curta).toContain(`https://imobiliary.com.br/leads?lead=${org.leadId}`);

    const linhas = await avisosDe(database.db, m.id);
    expect(linhas).toHaveLength(3);
    for (const linha of linhas) {
      expect(linha).toMatchObject({ status: 'enviado', tentativas: 1, tipo: 'lead_novo' });
      expect(linha.userId).toBe(org.corretor);
      expect(linha.enviadoEm!.getTime() - inicio).toBeLessThan(60_000);
    }
    const historico = await database.db
      .select()
      .from(schema.leadEvent)
      .where(and(eq(schema.leadEvent.leadId, org.leadId), eq(schema.leadEvent.tipo, 'aviso')));
    expect(historico).toHaveLength(3);

    await expect(processar(usados, m)).resolves.toEqual({ enviados: 0, falhas: [] });
    expect(usados.whatsapp.enviados).toHaveLength(1);
    expect(usados.email.enviados).toHaveLength(1);
    expect(usados.push.enviados).toHaveLength(1);
  });

  it('duas entregas ao mesmo tempo mandam uma vez', async () => {
    const usados = canais();
    const m = leadNovo();
    await Promise.all([processar(usados, m), processar(usados, m)]);
    expect([usados.whatsapp, usados.email, usados.push].map((c) => c.enviados.length)).toEqual([
      1, 1, 1,
    ]);
  });

  it('sem opt-in não há WhatsApp', async () => {
    const usados = canais();
    await processar(
      usados,
      mensagem({
        destinatario: { tipo: 'usuario', orgId: org.orgId, userId: org.dono },
        aviso: { modelo: 'lead_novo', leadId: org.leadId, listingId: org.listingId },
      }),
    );
    expect(usados.whatsapp.enviados).toHaveLength(0);
    expect(usados.email.enviados).toHaveLength(1);
  });

  it.each([
    ['fora do ar', true],
    ['recusado', false],
  ])('WhatsApp %s: e-mail e notificação saem, mesmo desligados', async (_caso, temporaria) => {
    await preferir(org.corretor, { preferenciasNotificacao: { email: false, push: false } });
    try {
      const usados = canais({ whatsapp: falha('whatsmiau_503', temporaria) });
      const m = leadNovo();
      const desfecho = await processar(usados, m);
      expect(desfecho.enviados).toBe(2);
      expect(desfecho.falhas).toEqual([
        { canal: 'whatsapp', codigo: 'whatsmiau_503', definitiva: !temporaria },
      ]);
      expect(desfecho.repetirEm).toBe(temporaria ? 15 : undefined);
      expect(await situacao(m.id)).toEqual({
        whatsapp: temporaria ? 'pendente' : 'falhou',
        email: 'enviado',
        push: 'enviado',
      });
      await processar(usados, m);
      expect(usados.email.enviados).toHaveLength(1);
      expect(usados.push.enviados).toHaveLength(1);
    } finally {
      await preferir(org.corretor, { preferenciasNotificacao: null });
    }
  });

  it('WhatsApp não configurado conta como falha e as reservas saem', async () => {
    const { email, push } = canais();
    const desfecho = await processar({ email, push }, leadNovo());
    expect(desfecho.falhas).toEqual([
      { canal: 'whatsapp', codigo: 'sem_configuracao', definitiva: true },
    ]);
    expect(desfecho.enviados).toBe(2);
  });

  it('id de outra organização não é encontrado', async () => {
    const usados = canais();
    const m = mensagem({
      destinatario: { tipo: 'usuario', orgId: org.orgId, userId: org.corretor },
      aviso: { modelo: 'lead_novo', leadId: outra.leadId, listingId: outra.listingId },
    });
    await expect(processar(usados, m)).resolves.toEqual({ enviados: 0, falhas: [] });
    const deFora = mensagem({
      destinatario: { tipo: 'usuario', orgId: org.orgId, userId: outra.corretor },
      aviso: { modelo: 'lead_novo', leadId: org.leadId, listingId: org.listingId },
    });
    await expect(processar(usados, deFora)).resolves.toEqual({ enviados: 0, falhas: [] });
    expect(usados.email.enviados).toHaveLength(0);
  });

  it('não grava nem registra dado pessoal', async () => {
    const m = leadNovo();
    await processar(canais({ whatsapp: falha('whatsmiau_500', true) }), m);
    const guardado = JSON.stringify(await avisosDe(database.db, m.id));
    for (const dado of [VISITANTE.nome, VISITANTE.email, '11988887777', 'corretor-a@']) {
      expect(registro.join('\n')).not.toContain(dado);
      expect(guardado).not.toContain(dado);
    }
    expect(registro.join('\n')).toContain('latenciaMs');
  });
});

describe('retentativas', () => {
  it('espera cresce a cada tentativa e termina em falha', async () => {
    const usados = canais({ email: falha('resend_503', true) });
    const m = mensagem({
      destinatario: { tipo: 'usuario', orgId: org.orgId, userId: org.dono },
      aviso: { modelo: 'vitrine_pausada' },
    });
    let agora = new Date('2026-12-02T12:00:00Z');
    const esperas: number[] = [];
    for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
      const desfecho = await processar(usados, m, agora);
      if (desfecho.repetirEm === undefined) {
        expect(desfecho.falhas).toEqual([
          { canal: 'email', codigo: 'resend_503', definitiva: true },
        ]);
        break;
      }
      esperas.push(desfecho.repetirEm);
      // Antes da hora, nada é enviado: só se pede a volta no tempo que falta.
      const cedo = new Date(agora.getTime() + 1000);
      await expect(processar(usados, m, cedo)).resolves.toEqual({
        enviados: 0,
        falhas: [],
        repetirEm: desfecho.repetirEm - 1,
      });
      agora = new Date(agora.getTime() + desfecho.repetirEm * 1000);
    }
    expect(esperas).toEqual([15, 30, 60, 120, 240, 480, 960]);
    expect(usados.email.enviados).toHaveLength(MAX_TENTATIVAS);
    expect(await situacao(m.id)).toEqual({ email: 'falhou' });
    await processar(usados, m, agora);
    expect(usados.email.enviados).toHaveLength(MAX_TENTATIVAS);
  });

  it('aparelho que cancelou é apagado', async () => {
    await inscrever(database.db, outra.dono, 'cancelado');
    const m = mensagem({
      destinatario: { tipo: 'usuario', orgId: outra.orgId, userId: outra.dono },
      aviso: { modelo: 'vitrine_pausada' },
    });
    const desfecho = await processar(
      canais({ push: () => ({ resultado: 'destino_expirado' }) }),
      m,
    );
    expect(desfecho.falhas).toEqual([{ canal: 'push', codigo: 'sem_aparelho', definitiva: true }]);
    expect(await aparelhosDe(database.db, outra.dono)).toHaveLength(0);
  });
});

describe('outros destinatários', () => {
  it('gestores: só quem administra', async () => {
    const usados = canais();
    await processar(
      usados,
      mensagem({
        destinatario: { tipo: 'gestores', orgId: org.orgId },
        aviso: { modelo: 'visita_pedida', visitId: org.visitId },
      }),
    );
    expect(usados.email.enviados.map((e) => e.destino.email)).toEqual(['dono-a@exemplo.test']);
  });

  it('visitante: só e-mail, com o link de confirmação', async () => {
    const usados = canais();
    const m = mensagem({
      destinatario: { tipo: 'visitante', orgId: org.orgId, leadId: org.leadId },
      aviso: { modelo: 'visita_confirmacao', visitId: org.visitId },
    });
    await processar(usados, m);
    expect(usados.whatsapp.enviados).toHaveLength(0);
    expect(usados.push.enviados).toHaveLength(0);
    const [{ destino, mensagem: enviada }] = usados.email.enviados as [
      (typeof usados.email.enviados)[number],
    ];
    expect(destino.email).toBe(VISITANTE.email);
    expect(enviada.texto).toContain(`https://${org.orgId}.imobiliary.com.br/visita/token-a`);
    expect(await avisosDe(database.db, m.id)).toMatchObject([
      { userId: null, leadId: org.leadId, status: 'enviado' },
    ]);
  });

  it('plataforma e titular: sem organização, e o código não fica no banco', async () => {
    const usados = canais();
    const daPlataforma = mensagem({
      destinatario: { tipo: 'plataforma' },
      aviso: { modelo: 'creci_atrasado', orgId: org.orgId },
    });
    await processar(usados, daPlataforma);
    expect(await avisosDe(database.db, daPlataforma.id)).toMatchObject([
      { orgId: null, userId: admin, canal: 'email', status: 'enviado' },
    ]);
    expect(usados.email.enviados[0]!.mensagem.texto).toContain('Imobiliária a');

    const doTitular = mensagem({
      destinatario: { tipo: 'titular', contato: 'titular@exemplo.test' },
      aviso: { modelo: 'codigo_verificacao', codigo: '482913' },
    });
    await processar(usados, doTitular);
    expect(usados.email.enviados[1]!.mensagem.texto).toContain('482913');
    const guardado = JSON.stringify(await avisosDe(database.db, doTitular.id));
    expect(guardado).toContain('codigo_verificacao');
    expect(guardado + registro.join('\n')).not.toMatch(/482913|titular@/);
  });

  it('resumo diário só para quem ligou, contando o que é de cada um', async () => {
    const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format();
    const resumo = (userId: string) =>
      mensagem({
        destinatario: { tipo: 'usuario', orgId: org.orgId, userId },
        aviso: { modelo: 'resumo_diario', dia: hoje },
      });
    const usados = canais();
    await processar(usados, resumo(org.corretor));
    expect(usados.email.enviados).toHaveLength(0);
    await preferir(org.corretor, { preferenciasNotificacao: { resumoDiario: true } });
    await processar(usados, resumo(org.corretor));
    expect(usados.email.enviados[0]!.mensagem.texto).toContain(
      'Contatos novos: 1. Visitas pedidas: 1.',
    );
  });
});
