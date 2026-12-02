// O consumidor de IA num banco temporário, com o login do papel de jobs (RLS) e a IA falsa.
import { aiJob, auditLog, withAdmin } from '@imobiliary/db';
import * as schema from '@imobiliary/db';
import { connectAs, connectTestDatabase } from '@imobiliary/db/testing';
import {
  type ClienteDeIa,
  FalhaDaIa,
  type PedidoDeIa,
  paraAiJob,
  reservaDoPedido,
  resumirCustos,
  type RespostaDeIa,
  usdDeMicro,
} from '@imobiliary/shared/ai';
import { type FnOutput, queueMessage, SERVER_FUNCTIONS } from '@imobiliary/shared/contracts';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { onAiText } from '../src/ai';
import { clienteGravado } from '../src/ai/gravado';
import { executarTrabalho } from '../src/ai/executar';
import { tarefaDeFotos, tarefaDeTexto } from '../src/ai/tarefas';
import {
  criarOrganizacao,
  criarTrabalho,
  lerTrabalho,
  type Organizacao,
  PESSOAIS,
} from './ai-apoio';

const owner = connectTestDatabase();
let jobs: Awaited<ReturnType<typeof connectAs>>;

beforeAll(async () => {
  jobs = await connectAs(owner.url, 'jobs', { max: 8 });
});
afterAll(async () => {
  await jobs?.close();
  await owner.close();
});

type Ids = { orgId: string; jobId: string };

const executar = (ids: Ids, cliente: ClienteDeIa | undefined = clienteGravado(), agora?: Date) =>
  executarTrabalho(
    {
      db: jobs.db,
      cliente,
      modelo: 'claude-haiku-5-5',
      tarefa: tarefaDeTexto,
      ...(agora && { agora: () => agora }),
    },
    ids,
  );

/** Responde sempre com o mesmo uso e o mesmo desfecho, e conta as chamadas. */
function clienteDeTeste(responder: (pedido: PedidoDeIa) => Promise<RespostaDeIa>) {
  const pedidos: PedidoDeIa[] = [];
  const cliente: ClienteDeIa = {
    gerar: (pedido) => {
      pedidos.push(pedido);
      return responder(pedido);
    },
  };
  return { ...cliente, pedidos };
}

const resposta = (saida: number, texto = '{"titulo":"Apartamento","descricao":"Dois quartos"}') =>
  Promise.resolve<RespostaDeIa>({
    texto,
    parada: 'fim',
    usos: [{ modelo: 'claude-haiku-5-5', entrada: 1000, saida }],
  });

const falhar = (falha: FalhaDaIa) => clienteDeTeste(() => Promise.reject(falha));

/** Gasto já feito no mês, num trabalho encerrado. */
const gastar = (org: Organizacao, usd: number) =>
  criarTrabalho(owner.db, org, { status: 'concluido', custoEstimado: usd });

async function gasto(orgId: string) {
  const [soma] = await owner.db
    .select({ usd: sql<string>`sum(${aiJob.custoEstimado})` })
    .from(aiJob)
    .where(eq(aiJob.orgId, orgId));
  return Number(soma!.usd);
}

/** Reserva do pedido de texto dos imóveis de teste, em dólares. */
async function reservaEmUsd() {
  const org = await criarOrganizacao(owner.db, 'medida');
  const cliente = clienteGravado();
  await executar(await criarTrabalho(owner.db, org), cliente);
  return usdDeMicro(reservaDoPedido(cliente.pedidos[0]!));
}

describe('trabalho de texto', () => {
  it('grava modelo, prompt, tokens, custo e o resultado do contrato', async () => {
    const org = await criarOrganizacao(owner.db, 'feliz');
    const ids = await criarTrabalho(owner.db, org, { resultado: { tom: 'acolhedor' } });
    const cliente = clienteGravado();

    expect(await executar(ids, cliente)).toMatchObject({ fim: 'concluido' });

    const job = await lerTrabalho(owner.db, ids.jobId);
    expect(job).toMatchObject({
      status: 'concluido',
      modelo: 'claude-haiku-5-5',
      promptVersao: 'texto-v1',
      tokensEntrada: 620,
      tokensSaida: 180,
      // 620 × US$ 0,10 + 180 × US$ 0,50, por milhão.
      custoEstimado: 0.000152,
      erro: null,
    });
    expect(job.concluidoEm).not.toBeNull();
    expect(paraAiJob(job)).toMatchObject({
      status: 'concluido',
      resultado: { titulo: 'Texto de demonstração do anúncio', avisos: [] },
    });
  });

  it('não envia dado de lead, endereço exato, coordenada nem texto livre', async () => {
    const org = await criarOrganizacao(owner.db, 'privacidade');
    const cliente = clienteGravado();
    await executar(await criarTrabalho(owner.db, org), cliente);

    const enviado = JSON.stringify(cliente.pedidos);
    for (const valor of Object.values({ ...PESSOAIS, ...PESSOAIS.lead })) {
      if (typeof valor !== 'object') expect(enviado).not.toContain(String(valor));
    }
    expect(enviado).not.toContain(org.userId);
    expect(enviado).toContain('piscina');
    expect(enviado).toContain('Santo André');
  });

  it('entrega repetida não chama a IA nem cobra de novo', async () => {
    const org = await criarOrganizacao(owner.db, 'repetida');
    const ids = await criarTrabalho(owner.db, org);
    const cliente = clienteGravado();
    await executar(ids, cliente);
    const antes = await lerTrabalho(owner.db, ids.jobId);

    expect(await executar(ids, cliente)).toEqual({ fim: 'ignorado' });
    expect(cliente.pedidos).toHaveLength(1);
    expect(await lerTrabalho(owner.db, ids.jobId)).toEqual(antes);
  });

  it('ignora trabalho de outra organização, inexistente ou de outro tipo', async () => {
    const [a, b] = [
      await criarOrganizacao(owner.db, 'dona'),
      await criarOrganizacao(owner.db, 'intrusa'),
    ];
    const ids = await criarTrabalho(owner.db, a);
    const fotos = await criarTrabalho(owner.db, a, { tipo: 'fotos' });
    const cliente = clienteGravado();
    for (const alvo of [{ ...ids, orgId: b.orgId }, { ...ids, jobId: 'nao-existe' }, fotos]) {
      expect(await executar(alvo, cliente)).toEqual({ fim: 'ignorado' });
    }
    expect(cliente.pedidos).toHaveLength(0);
  });
});

describe('teto de gasto (D27)', () => {
  it('no teto, termina com a mensagem do limite sem chamar a IA', async () => {
    const org = await criarOrganizacao(owner.db, 'teto');
    await gastar(org, 2.9999);
    const ids = await criarTrabalho(owner.db, org);
    const cliente = clienteGravado();

    expect(await executar(ids, cliente)).toMatchObject({ fim: 'erro' });

    expect(cliente.pedidos).toHaveLength(0);
    const job = await lerTrabalho(owner.db, ids.jobId);
    expect(job.custoEstimado).toBe(0);
    expect(paraAiJob(job).erro).toEqual({
      code: 'limite_ia',
      message: 'O limite de IA da conta acabou neste mês. Ele volta no dia 1º',
    });
  });

  it('gasto do mês anterior e de outra organização não conta', async () => {
    const org = await criarOrganizacao(owner.db, 'mes');
    const outra = await criarOrganizacao(owner.db, 'vizinha');
    await gastar(outra, 3);
    await criarTrabalho(owner.db, org, {
      status: 'concluido',
      custoEstimado: 3,
      criadoEm: new Date(Date.now() - 40 * 86_400_000),
    });
    expect(await executar(await criarTrabalho(owner.db, org))).toMatchObject({ fim: 'concluido' });
  });

  it('chamadas simultâneas não estouram o teto', async () => {
    const reserva = await reservaEmUsd();
    const org = await criarOrganizacao(owner.db, 'corrida');
    // Cabem duas reservas e meia.
    const inicial = Math.floor((3 - reserva * 2.5) * 1e6) / 1e6;
    await gastar(org, inicial);
    const fila = [];
    for (let i = 0; i < 6; i++) fila.push(await criarTrabalho(owner.db, org));

    // A API só responde depois que todos os trabalhos já decidiram se podiam chamar.
    let soltar!: () => void;
    const portao = new Promise<void>((resolve) => (soltar = resolve));
    let decididos = 0;
    const decidir = () => {
      if (++decididos === fila.length) soltar();
    };
    const cliente = clienteDeTeste(async () => {
      decidir();
      await portao;
      return resposta(100);
    });

    const desfechos = await Promise.all(
      fila.map(async (ids) => {
        const desfecho = await executar(ids, cliente);
        if (desfecho.fim === 'erro') decidir();
        return desfecho.fim;
      }),
    );

    expect(cliente.pedidos).toHaveLength(2);
    expect(desfechos.filter((fim) => fim === 'concluido')).toHaveLength(2);
    expect(desfechos.filter((fim) => fim === 'erro')).toHaveLength(4);
    expect(await gasto(org.orgId)).toBeLessThanOrEqual(3);
    // Depois do acerto, só o custo real das duas chamadas fica somado.
    expect(await gasto(org.orgId)).toBeCloseTo(inicial + 2 * 0.00015, 6);
  });

  it('ao passar de 80%, registra um único alerta por mês', async () => {
    const org = await criarOrganizacao(owner.db, 'alerta');
    await gastar(org, 2.399);
    const caro = clienteDeTeste(() => resposta(2500));

    const primeiro = await executar(await criarTrabalho(owner.db, org), caro);
    expect(primeiro.alerta?.gastoUsd).toBeGreaterThanOrEqual(2.4);
    const segundo = await executar(await criarTrabalho(owner.db, org), caro);
    expect(segundo.alerta).toBeUndefined();

    const registros = await owner.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.orgId, org.orgId), eq(auditLog.acao, 'ia.alerta_de_gasto')));
    expect(registros).toHaveLength(1);
  });

  it('abaixo de 80% não alerta', async () => {
    const org = await criarOrganizacao(owner.db, 'folga');
    await gastar(org, 1);
    const desfecho = await executar(await criarTrabalho(owner.db, org));
    expect(desfecho.alerta).toBeUndefined();
  });

  it('o admin da plataforma vê o custo por organização (corpo de admin.aiCosts)', async () => {
    const org = await criarOrganizacao(owner.db, 'admin');
    await gastar(org, 2.5);
    await executar(await criarTrabalho(owner.db, org));
    const [admin] = await owner.db
      .insert(schema.user)
      .values({ nome: 'Admin', email: 'plataforma@exemplo.test', adminPlataforma: true })
      .returning();
    const login = await connectAs(owner.url, 'admin');
    try {
      const linhas = await withAdmin(login.db, { adminId: admin!.id, action: 'aiCosts' }, (tx) =>
        tx
          .select({
            orgId: schema.organization.id,
            nome: schema.organization.nome,
            textos: sql<number>`count(*) filter (where ${aiJob.tipo} = 'texto')::int`,
            custoUsd: sql<string>`sum(${aiJob.custoEstimado})`,
          })
          .from(aiJob)
          .innerJoin(schema.organization, eq(schema.organization.id, aiJob.orgId))
          .where(eq(aiJob.orgId, org.orgId))
          .groupBy(schema.organization.id),
      );
      const corpo = SERVER_FUNCTIONS['admin.aiCosts'].output.parse(
        resumirCustos('2026-12', linhas),
      ) as FnOutput<'admin.aiCosts'>;
      expect(corpo.organizacoes).toEqual([
        { orgId: org.orgId, nome: 'Org admin', textos: 2, custoUsd: 2.51, alerta: true },
      ]);
    } finally {
      await login.close();
    }
  });
});

describe('falhas e reprocessamento', () => {
  it('com outra tentativa em andamento, o consumidor reenvia a mensagem com espera', async () => {
    const org = await criarOrganizacao(owner.db, 'reenvio');
    const posseAte = new Date(Date.now() + 90_000).toISOString();
    const ids = await criarTrabalho(owner.db, org, {
      status: 'processando',
      resultado: { tentativas: 1, posseAte },
    });
    const send = vi.fn(() => Promise.resolve());
    const env = { HYPERDRIVE: { connectionString: jobs.url }, QUEUE_AI_TEXT: { send } };
    const meta = { id: ids.jobId, ocorridoEm: new Date().toISOString() };
    const message = queueMessage('ai.text', ids, meta);

    await onAiText(message, { env: env as unknown as Env, messageId: 'm', attempts: 1 });

    expect(send).toHaveBeenCalledWith(message, { delaySeconds: expect.any(Number) as unknown });
  });

  it('erro temporário sem cobrança devolve a reserva e adia; na 3ª vira erro', async () => {
    const org = await criarOrganizacao(owner.db, 'instavel');
    const ids = await criarTrabalho(owner.db, org);
    const cliente = falhar(new FalhaDaIa('nao', true, 529));

    expect(await executar(ids, cliente)).toMatchObject({ fim: 'adiado', segundos: 30 });
    expect(await lerTrabalho(owner.db, ids.jobId)).toMatchObject({
      status: 'pendente',
      custoEstimado: 0,
    });
    expect(await executar(ids, cliente)).toMatchObject({ fim: 'adiado', segundos: 60 });
    expect(await executar(ids, cliente)).toMatchObject({ fim: 'erro' });
    expect(await executar(ids, cliente)).toEqual({ fim: 'ignorado' });
    expect(cliente.pedidos).toHaveLength(3);
    expect(paraAiJob(await lerTrabalho(owner.db, ids.jobId)).erro?.code).toBe(
      'servico_indisponivel',
    );
  });

  it('sem resposta da API, a reserva continua contada', async () => {
    const org = await criarOrganizacao(owner.db, 'timeout');
    const ids = await criarTrabalho(owner.db, org);
    const cliente = falhar(new FalhaDaIa('talvez', true));
    await executar(ids, cliente);
    const reserva = usdDeMicro(reservaDoPedido(cliente.pedidos[0]!));
    expect((await lerTrabalho(owner.db, ids.jobId)).custoEstimado).toBeCloseTo(reserva, 6);

    await executar(ids);
    expect((await lerTrabalho(owner.db, ids.jobId)).custoEstimado).toBeCloseTo(
      reserva + 0.000152,
      6,
    );
  });

  it('resposta fora do contrato é cobrada, vira erro e não repete', async () => {
    const org = await criarOrganizacao(owner.db, 'invalida');
    const ids = await criarTrabalho(owner.db, org);
    const longo = JSON.stringify({ titulo: 'x'.repeat(101), descricao: 'ok' });
    const cliente = clienteDeTeste(() => resposta(100, longo));
    expect(await executar(ids, cliente)).toMatchObject({ fim: 'erro' });
    expect(await lerTrabalho(owner.db, ids.jobId)).toMatchObject({
      status: 'erro',
      custoEstimado: 0.00015,
    });
  });

  it('com outra tentativa em andamento, adia; posse vencida, assume sem apagar a reserva', async () => {
    const org = await criarOrganizacao(owner.db, 'posse');
    const posseAte = new Date(Date.now() + 90_000).toISOString();
    const ids = await criarTrabalho(owner.db, org, {
      status: 'processando',
      custoEstimado: 0.002,
      resultado: { tentativas: 1, posseAte },
    });
    const cliente = clienteGravado();

    const adiado = await executar(ids, cliente);
    expect(adiado.fim).toBe('adiado');
    expect(adiado.segundos).toBeGreaterThan(0);
    expect(cliente.pedidos).toHaveLength(0);

    expect(await executar(ids, cliente, new Date(Date.now() + 120_000))).toMatchObject({
      fim: 'concluido',
    });
    expect((await lerTrabalho(owner.db, ids.jobId)).custoEstimado).toBeCloseTo(0.002152, 6);
  });

  it('sem cliente configurado, imóvel na lixeira ou fotos: erro sem custo', async () => {
    const org = await criarOrganizacao(owner.db, 'recusas');
    const semCliente = await criarTrabalho(owner.db, org);
    await executarTrabalho(
      { db: jobs.db, cliente: undefined, modelo: 'claude-haiku-5-5', tarefa: tarefaDeTexto },
      semCliente,
    );
    const fotos = await criarTrabalho(owner.db, org, { tipo: 'fotos' });
    await executarTrabalho(
      { db: jobs.db, cliente: clienteGravado(), modelo: 'claude-haiku-5-5', tarefa: tarefaDeFotos },
      fotos,
    );
    await owner.db
      .update(schema.listing)
      .set({ excluidoEm: new Date() })
      .where(eq(schema.listing.id, org.listingId));
    const apagado = await criarTrabalho(owner.db, org);
    await executar(apagado);

    const codigos = [semCliente, fotos, apagado].map(async ({ jobId }) => {
      const job = await lerTrabalho(owner.db, jobId);
      expect(job.custoEstimado).toBe(0);
      return paraAiJob(job).erro?.code;
    });
    expect(await Promise.all(codigos)).toEqual([
      'servico_indisponivel',
      'nao_implementado',
      'nao_encontrado',
    ]);
  });
});
