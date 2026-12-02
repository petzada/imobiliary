// Criação de cliente, assinatura e NFS-e (E15-01, RF-81, D17) sobre um banco temporário.
import { auditLog, organization, subscription } from '@imobiliary/db';
import { Checkout } from '@imobiliary/shared/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { ErroAsaas, type Asaas } from '../src/server/billing/asaas/gateway';
import { montarCobranca, NOTA, type Cobranca } from './billing-apoio';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });

let c: Cobranca;
beforeAll(async () => {
  c = await montarCobranca();
});
afterAll(() => c?.encerrar());

const falha = (code: string) => ({ body: { code } });

describe('assinar', () => {
  it('Pix mensal: cobra no fim do teste, liga a NFS-e e não guarda o documento', async () => {
    const quem = await c.novaOrg();
    const checkout = Checkout.parse(await c.assinar(quem));
    expect(checkout.assinatura).toEqual({
      plano: 'corretor',
      ciclo: 'mensal',
      assentos: 1,
      status: 'pendente',
      valor: 149,
      formaPagamento: 'pix',
      proximoVencimento: '2026-12-10',
    });
    expect(checkout.pagamentoUrl).toContain('/i/pay_');
    expect(checkout.pixCopiaECola).toBeTruthy();
    const [linha] = await c.assinaturas(quem.orgId);
    expect(c.asaas.notaFiscalDe(linha!.asaasId!)).toEqual(NOTA);
    expect(await c.faturas(quem.orgId)).toHaveLength(1);
    const trilha = await c.database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.orgId, quem.orgId));
    expect(trilha.map((a) => a.acao)).toEqual(['cobranca.assinar']);
    expect(JSON.stringify([linha, trilha])).not.toContain('00000000000');
  });

  it.each([
    ['boleto', 'mensal', 'autonomo', 0, 1, 149],
    ['cartao', 'anual', 'autonomo', 0, 1, 1490],
    ['pix', 'mensal', 'imobiliaria', 1, 2, 218],
    ['boleto', 'anual', 'imobiliaria', 3, 3, 3270],
  ] as const)('%s %s, %s', async (formaPagamento, ciclo, tipo, corretores, assentos, valor) => {
    const quem = await c.novaOrg({ tipo, corretores });
    const checkout = await c.assinar(quem, { formaPagamento, ciclo });
    expect(checkout.assinatura).toMatchObject({ assentos, valor, formaPagamento, ciclo });
    expect(checkout.pixCopiaECola === null).toBe(formaPagamento !== 'pix');
    expect(checkout.pagamentoUrl).not.toBeNull();
  });

  it('dois cliques não criam duas assinaturas; outra escolha é conflito', async () => {
    const quem = await c.novaOrg();
    const antes = c.asaas.totais();
    const [a, b] = await Promise.all([c.assinar(quem), c.assinar(quem)]);
    expect(a).toEqual(b);
    expect(c.asaas.totais()).toEqual({
      clientes: antes.clientes + 1,
      assinaturas: antes.assinaturas + 1,
    });
    expect(await c.assinaturas(quem.orgId)).toHaveLength(1);
    await expect(c.assinar(quem, { formaPagamento: 'boleto' })).rejects.toMatchObject(
      falha('conflito'),
    );
  });

  it('falha depois de criar no Asaas: o webhook adota a linha e repetir não duplica', async () => {
    const quem = await c.novaOrg();
    c.asaas.eventos();
    const semNota: Asaas = {
      ...c.asaas,
      configurarNotaFiscal: () => Promise.reject(new ErroAsaas(500)),
    };
    await expect(c.assinar(quem, {}, semNota)).rejects.toThrow(ErroAsaas);
    const antes = c.asaas.totais();
    expect((await c.assinaturas(quem.orgId))[0]!.asaasId).toBeNull();

    await c.entregarTodos(c.asaas.eventos());
    const [adotada] = await c.assinaturas(quem.orgId);
    expect(adotada!.asaasId).toMatch(/^sub_/);
    expect(await c.faturas(quem.orgId)).toHaveLength(1);

    await c.assinar(quem, { pagador: undefined });
    expect(c.asaas.totais()).toEqual(antes);
    expect(c.asaas.notaFiscalDe(adotada!.asaasId!)).toEqual(NOTA);
  });

  it('depois de cancelar, assina de novo com o mesmo cliente e sem cobrar o que já pagou', async () => {
    const quem = await c.novaOrg();
    await c.assinar(quem);
    const [fatura] = await c.faturas(quem.orgId);
    c.asaas.eventos();
    c.asaas.simular.pagar(fatura!.asaasId!);
    await c.entregarTodos(c.asaas.eventos());
    const [primeira] = await c.assinaturas(quem.orgId);
    await c.asaas.removerAssinatura(primeira!.asaasId!);
    await c.entregarTodos(c.asaas.eventos());

    const antes = c.asaas.totais();
    const nova = await c.assinar(quem, { pagador: undefined });
    expect(nova.assinatura.proximoVencimento).toBe('2027-01-10');
    expect(c.asaas.totais().clientes).toBe(antes.clientes);
    const linhas = await c.assinaturas(quem.orgId);
    expect(linhas.map((l) => l.status).sort()).toEqual(['cancelada', 'pendente']);
  });

  it('exige o documento na primeira vez, CRECI validado e conta não suspensa', async () => {
    const quem = await c.novaOrg();
    await expect(c.assinar(quem, { pagador: undefined })).rejects.toMatchObject({
      body: { code: 'validacao', campos: [{ campo: 'cpfCnpj' }] },
    });
    const mudar = (dados: Partial<typeof organization.$inferInsert>) =>
      c.database.db.update(organization).set(dados).where(eq(organization.id, quem.orgId));
    await mudar({ statusConta: 'suspensa' });
    await expect(c.assinar(quem)).rejects.toMatchObject(falha('conta_inativa'));
    await mudar({ creciValidadoEm: null });
    await expect(c.assinar(quem)).rejects.toMatchObject(falha('creci_nao_validado'));
    expect(
      await c.database.db.select().from(subscription).where(eq(subscription.orgId, quem.orgId)),
    ).toHaveLength(0);
  });
});
