// Cliente HTTP do Asaas e a configuração fechada por padrão, sem rede.
import { describe, expect, it, vi } from 'vitest';

import { configNotaFiscal, criarAsaas } from '../src/server/billing/ambiente';
import { ErroAsaas, somarCiclo } from '../src/server/billing/asaas/gateway';
import { asaasHttp } from '../src/server/billing/asaas/http';

const assinatura = {
  id: 'sub_1',
  customer: 'cus_1',
  billingType: 'CREDIT_CARD',
  cycle: 'MONTHLY',
  value: 149,
  status: 'ACTIVE',
};

function comRespostas(...respostas: [number, unknown][]) {
  const buscar = vi.fn<typeof fetch>(() => {
    const [status, corpo] = respostas.shift()!;
    return Promise.resolve(Response.json(corpo, { status }));
  });
  const pedidos = () =>
    buscar.mock.calls.map(([url, init]) => ({
      url: url as string,
      metodo: init!.method,
      chave: (init!.headers as Record<string, string>).access_token,
      corpo: init!.body ? (JSON.parse(init!.body as string) as object) : undefined,
    }));
  return { asaas: asaasHttp({ chave: 'chave-ficticia', ambiente: 'sandbox', buscar }), pedidos };
}

describe('cliente HTTP do Asaas', () => {
  it('cria a assinatura no sandbox sem nenhum dado de cartão', async () => {
    const { asaas, pedidos } = comRespostas([200, assinatura]);
    await asaas.criarAssinatura({
      customer: 'cus_1',
      billingType: 'CREDIT_CARD',
      cycle: 'MONTHLY',
      value: 149,
      nextDueDate: '2026-12-10',
      description: 'Assinatura Imobiliary',
      externalReference: 'linha-1',
    });
    const [pedido] = pedidos();
    expect(pedido).toMatchObject({
      url: 'https://api-sandbox.asaas.com/v3/subscriptions',
      metodo: 'POST',
      chave: 'chave-ficticia',
    });
    expect(Object.keys(pedido!.corpo!).sort()).toEqual([
      'billingType',
      'customer',
      'cycle',
      'description',
      'externalReference',
      'nextDueDate',
      'value',
    ]);
  });

  it('liga a NFS-e só quando ainda não há configuração', async () => {
    const nota = { municipalServiceCode: '1.05', municipalServiceName: 'Teste', iss: 2 };
    const nova = comRespostas([404, {}], [200, {}]);
    await nova.asaas.configurarNotaFiscal('sub_1', nota);
    expect(nova.pedidos()[1]).toMatchObject({
      url: 'https://api-sandbox.asaas.com/v3/subscriptions/sub_1/invoiceSettings',
      corpo: { effectiveDatePeriod: 'ON_PAYMENT_CONFIRMATION', taxes: { iss: 2 } },
    });
    const pronta = comRespostas([200, {}]);
    await pronta.asaas.configurarNotaFiscal('sub_1', nota);
    expect(pronta.pedidos()).toHaveLength(1);
  });

  it('inexistente é nulo, id estranho não vira URL e o erro não leva o corpo', async () => {
    const { asaas, pedidos } = comRespostas(
      [404, {}],
      [200, { data: [{ ...assinatura, deleted: true }] }],
      [400, { errors: [{ description: 'cpf 000.000.000-00' }] }],
    );
    expect(await asaas.cobranca('pay_1')).toBeNull();
    expect(await asaas.cobranca('../customers')).toBeNull();
    expect(await asaas.assinaturaPorReferencia('linha 1')).toBeNull();
    expect(pedidos().map((p) => p.url)).toEqual([
      'https://api-sandbox.asaas.com/v3/payments/pay_1',
      'https://api-sandbox.asaas.com/v3/subscriptions?externalReference=linha+1',
    ]);
    const erro = await asaas
      .criarCliente({ name: 'x', cpfCnpj: '1', externalReference: 'o' })
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroAsaas);
    expect(String(erro)).toBe('ErroAsaas: Asaas respondeu 400');
  });
});

describe('configuração', () => {
  it('sem chave, o Asaas falso só existe no modo local', async () => {
    expect(() => criarAsaas({}, false)).toThrow('Serviço indisponível');
    expect(() => criarAsaas({ ASAAS_API_KEY: 'x' }, false)).toThrow('Serviço indisponível');
    expect(await criarAsaas({}, true).cobranca('pay_nao_existe')).toBeNull();
  });

  it('sem dados fiscais não há assinatura fora do modo local', () => {
    expect(() => configNotaFiscal({}, false)).toThrow('Serviço indisponível');
    expect(
      configNotaFiscal(
        { ASAAS_NFSE_CODIGO: '1.05', ASAAS_NFSE_SERVICO: 'Software', ASAAS_NFSE_ISS: '2,9' },
        false,
      ),
    ).toEqual({ municipalServiceCode: '1.05', municipalServiceName: 'Software', iss: 2.9 });
  });

  it('o ciclo respeita o fim do mês', () => {
    expect(somarCiclo('2027-01-31', 'MONTHLY')).toBe('2027-02-28');
    expect(somarCiclo('2028-02-29', 'YEARLY')).toBe('2029-02-28');
  });
});
