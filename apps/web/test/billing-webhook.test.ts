// Webhook do Asaas (E15-01) repetido, simultâneo e fora de ordem, sobre um banco temporário com o
// login do papel de jobs. O Asaas é o falso: nenhuma chamada real.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { EventoAsaas } from '../src/server/billing/asaas/falso';
import { ErroAsaas, type Asaas } from '../src/server/billing/asaas/gateway';
import { AGORA, montarCobranca, TOKEN, type Cobranca } from './billing-apoio';

// Banco no Neon: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });

let c: Cobranca;
beforeAll(async () => {
  c = await montarCobranca();
});
afterAll(() => c?.encerrar());

/** Organização assinante com os eventos da criação já entregues. */
async function assinante(pedido: Parameters<Cobranca['assinar']>[1] = {}) {
  const quem = await c.novaOrg();
  await c.assinar(quem, pedido);
  await c.entregarTodos(c.asaas.eventos());
  const [assinatura] = await c.assinaturas(quem.orgId);
  const [fatura] = await c.faturas(quem.orgId);
  return { ...quem, subId: assinatura!.asaasId!, payId: fatura!.asaasId! };
}

const estado = async (orgId: string) => ({
  assinaturas: (await c.assinaturas(orgId)).map((a) => a.status),
  faturas: (await c.faturas(orgId)).map((f) => f.status),
});

const nomes = (eventos: EventoAsaas[]) => eventos.map((e) => e.event);

describe('autenticação e corpo', () => {
  const evento = { id: 'evt_auth', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_x' } };

  it('recusa sem token, com token errado ou sem token configurado', async () => {
    const antes = (await c.recebidos()).length;
    expect((await c.entregar(evento, { token: null })).status).toBe(401);
    expect((await c.entregar(evento, { token: `${TOKEN}x` })).status).toBe(401);
    expect((await c.entregar(evento, { esperado: '' })).status).toBe(401);
    expect((await c.entregar(evento, { token: 'curto', esperado: 'curto' })).status).toBe(401);
    expect(await c.recebidos()).toHaveLength(antes);
  });

  it('recusa corpo fora do contrato', async () => {
    expect((await c.entregar('não é json')).status).toBe(400);
    expect((await c.entregar({ event: 'PAYMENT_RECEIVED' })).status).toBe(400);
    expect((await c.entregar({ ...evento, x: 'a'.repeat(100_001) })).status).toBe(400);
  });

  it('confirma e guarda o que não é de uma assinatura nossa', async () => {
    expect(await c.entregar(evento)).toEqual({ status: 200, resultado: 'ignorado' });
    expect(await c.entregar(evento)).toEqual({ status: 200, resultado: 'repetido' });
    const outro = { id: 'evt_outro', event: 'TRANSFER_DONE' };
    expect(await c.entregar(outro)).toEqual({ status: 200, resultado: 'ignorado' });
  });
});

describe('evento repetido', () => {
  it('aplica uma vez só, sem voltar a consultar o Asaas', async () => {
    const { orgId, payId } = await assinante();
    c.asaas.simular.pagar(payId);
    const eventos = c.asaas.eventos();
    expect(nomes(eventos)).toEqual(['PAYMENT_RECEIVED', 'INVOICE_CREATED']);
    await c.entregarTodos(eventos);
    const antes = { f: await c.faturas(orgId), a: await c.assinaturas(orgId) };

    const mudo = new Proxy({} as Asaas, {
      get: () => () => Promise.reject(new Error('não deveria consultar')),
    });
    for (const evento of eventos) {
      expect(await c.entregar(evento, { gateway: mudo })).toEqual({
        status: 200,
        resultado: 'repetido',
      });
    }
    expect({ f: await c.faturas(orgId), a: await c.assinaturas(orgId) }).toEqual(antes);
    expect(await estado(orgId)).toEqual({ assinaturas: ['ativa'], faturas: ['paga'] });
  });

  it('entregas simultâneas do mesmo evento geram um efeito', async () => {
    const { orgId, payId } = await assinante();
    c.asaas.simular.pagar(payId);
    const [evento] = c.asaas.eventos();
    const respostas = await Promise.all([1, 2, 3].map(() => c.entregar(evento)));
    expect(respostas.map((r) => r.resultado).sort()).toEqual(['aplicado', 'repetido', 'repetido']);
    expect((await c.recebidos()).filter((e) => e.eventoId === evento!.id)).toHaveLength(1);
    expect(await c.faturas(orgId)).toHaveLength(1);
  });
});

describe('fora de ordem', () => {
  it('atraso entregue depois do pagamento não derruba a conta', async () => {
    const { orgId, subId, payId } = await assinante({ formaPagamento: 'boleto' });
    c.asaas.simular.pagar(payId);
    await c.entregarTodos(c.asaas.eventos());
    const renovacao = c.asaas.simular.renovar(subId);
    c.asaas.simular.vencer(renovacao);
    c.asaas.simular.pagar(renovacao);
    const eventos = c.asaas.eventos();
    expect(nomes(eventos).slice(0, 4)).toEqual([
      'PAYMENT_CREATED',
      'PAYMENT_OVERDUE',
      'PAYMENT_CONFIRMED',
      'PAYMENT_RECEIVED',
    ]);
    await c.entregarTodos(eventos.reverse());
    expect(await estado(orgId)).toEqual({ assinaturas: ['ativa'], faturas: ['paga', 'paga'] });
    const [assinatura] = await c.assinaturas(orgId);
    // Fim do teste (10/12), pago; a renovação (10/01) também: o período vai até 10/02.
    expect(assinatura!.periodoFim).toEqual(new Date('2027-02-10T23:59:59-03:00'));
    expect(assinatura!.vencimento).toBe('2027-02-10');
  });

  it('vencimento deixa a assinatura inadimplente e o pagamento a reativa', async () => {
    const { orgId, payId } = await assinante();
    c.asaas.simular.vencer(payId);
    const atraso = c.asaas.eventos();
    await c.entregarTodos(atraso);
    expect(await estado(orgId)).toEqual({ assinaturas: ['inadimplente'], faturas: ['vencida'] });
    c.asaas.simular.pagar(payId);
    await c.entregarTodos(c.asaas.eventos());
    await c.entregarTodos(atraso);
    expect(await estado(orgId)).toEqual({ assinaturas: ['ativa'], faturas: ['paga'] });
  });

  it('evento antigo depois do cancelamento não reabre nada', async () => {
    const quem = await c.novaOrg();
    await c.assinar(quem);
    const criacao = c.asaas.eventos();
    const [linha] = await c.assinaturas(quem.orgId);
    await c.asaas.removerAssinatura(linha!.asaasId!);
    await c.entregarTodos(c.asaas.eventos().reverse());
    await c.entregarTodos(criacao);
    expect(await estado(quem.orgId)).toEqual({
      assinaturas: ['cancelada'],
      faturas: ['cancelada'],
    });
    const [cancelada] = await c.assinaturas(quem.orgId);
    expect(cancelada).toMatchObject({ canceladoEm: AGORA, vencimento: null });
  });

  it('a NFS-e pode chegar antes do pagamento; cancelada, o link sai', async () => {
    const { orgId, payId } = await assinante({ formaPagamento: 'cartao' });
    c.asaas.simular.pagar(payId);
    c.asaas.simular.autorizarNota(payId);
    const eventos = c.asaas.eventos();
    expect(nomes(eventos)).toEqual(['PAYMENT_CONFIRMED', 'INVOICE_CREATED', 'INVOICE_AUTHORIZED']);
    await c.entregarTodos(eventos.reverse());
    const [fatura] = await c.faturas(orgId);
    expect(fatura).toMatchObject({ status: 'paga', formaPagamento: 'cartao' });
    expect(fatura!.urlNfse).toMatch(/\.pdf$/);

    c.asaas.simular.estornar(payId);
    c.asaas.simular.cancelarNota(payId);
    await c.entregarTodos(c.asaas.eventos().reverse());
    expect((await c.faturas(orgId))[0]).toMatchObject({ status: 'estornada', urlNfse: null });
    expect((await c.assinaturas(orgId))[0]!.status).toBe('pendente');
  });
});

describe('falhas', () => {
  it('com o Asaas fora do ar responde 503, não grava nada e a reentrega aplica', async () => {
    const { orgId, payId } = await assinante();
    c.asaas.simular.pagar(payId);
    const [evento] = c.asaas.eventos();
    // Cai na releitura, já dentro da transação que registraria o evento.
    let leituras = 0;
    const instavel: Asaas = {
      ...c.asaas,
      cobranca: (id) =>
        ++leituras > 1 ? Promise.reject(new ErroAsaas(500)) : c.asaas.cobranca(id),
    };
    expect((await c.entregar(evento, { gateway: instavel })).status).toBe(503);
    expect((await c.recebidos()).filter((e) => e.eventoId === evento!.id)).toHaveLength(0);
    expect(await estado(orgId)).toEqual({ assinaturas: ['pendente'], faturas: ['pendente'] });
    expect(await c.entregar(evento)).toEqual({ status: 200, resultado: 'aplicado' });
    expect(await estado(orgId)).toEqual({ assinaturas: ['ativa'], faturas: ['paga'] });
  });
});
