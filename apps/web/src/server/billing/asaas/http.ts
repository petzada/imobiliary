// Cliente da API v3 do Asaas. Os testes usam um `buscar` falso: nenhuma chamada real.
import { z } from 'zod';

import {
  AssinaturaAsaas,
  ClienteAsaas,
  CobrancaAsaas,
  ErroAsaas,
  ID_ASAAS,
  NotaAsaas,
  type Asaas,
} from './gateway';

export const URL_DO_ASAAS = {
  sandbox: 'https://api-sandbox.asaas.com/v3',
  producao: 'https://api.asaas.com/v3',
} as const;
export type AmbienteAsaas = keyof typeof URL_DO_ASAAS;

const PRAZO_MS = 10_000;

const lista = <T extends z.ZodType>(item: T) => z.looseObject({ data: z.array(item) });

export interface OpcoesAsaas {
  chave: string;
  ambiente: AmbienteAsaas;
  buscar?: typeof fetch;
}

export function asaasHttp({ chave, ambiente, buscar = fetch }: OpcoesAsaas): Asaas {
  async function pedir(metodo: string, caminho: string, corpo?: object): Promise<unknown> {
    const resposta = await buscar(URL_DO_ASAAS[ambiente] + caminho, {
      method: metodo,
      headers: {
        access_token: chave,
        'user-agent': 'imobiliary',
        ...(corpo && { 'content-type': 'application/json' }),
      },
      body: corpo && JSON.stringify(corpo),
      signal: AbortSignal.timeout(PRAZO_MS),
    });
    if (!resposta.ok) throw new ErroAsaas(resposta.status);
    return resposta.json();
  }

  const enviar = async <T extends z.ZodType>(s: T, metodo: string, caminho: string, c?: object) =>
    s.parse(await pedir(metodo, caminho, c));

  /** `null` quando o recurso não existe. */
  async function ler<T extends z.ZodType>(s: T, caminho: string): Promise<z.output<T> | null> {
    try {
      return await enviar(s, 'GET', caminho);
    } catch (erro) {
      if (erro instanceof ErroAsaas && erro.status === 404) return null;
      throw erro;
    }
  }

  const porId = <T extends z.ZodType>(s: T, base: string, id: string, resto = '') =>
    ID_ASAAS.test(id) ? ler(s, `${base}/${id}${resto}`) : Promise.resolve(null);

  const caminho = (base: string, id: string) => {
    if (!ID_ASAAS.test(id)) throw new ErroAsaas(404);
    return `${base}/${id}`;
  };

  const porReferencia = async <T extends z.ZodType>(s: T, base: string, referencia: string) => {
    const query = new URLSearchParams({ externalReference: referencia });
    const { data } = await enviar(lista(s), 'GET', `${base}?${query.toString()}`);
    const vivos = data as (z.output<T> & { deleted?: boolean })[];
    return vivos.find((item) => !item.deleted) ?? null;
  };

  return {
    clientePorReferencia: (referencia) => porReferencia(ClienteAsaas, '/customers', referencia),
    criarCliente: (dados) => enviar(ClienteAsaas, 'POST', '/customers', dados),
    assinaturaPorReferencia: (referencia) =>
      porReferencia(AssinaturaAsaas, '/subscriptions', referencia),
    criarAssinatura: (dados) => enviar(AssinaturaAsaas, 'POST', '/subscriptions', dados),
    atualizarAssinatura: (id, mudanca) =>
      enviar(AssinaturaAsaas, 'PUT', caminho('/subscriptions', id), {
        ...mudanca,
        updatePendingPayments: true,
      }),
    async removerAssinatura(id) {
      await pedir('DELETE', caminho('/subscriptions', id));
    },
    async configurarNotaFiscal(id, { iss, ...servico }) {
      const destino = `${caminho('/subscriptions', id)}/invoiceSettings`;
      if (await ler(z.looseObject({}), destino)) return;
      await pedir('POST', destino, {
        ...servico,
        effectiveDatePeriod: 'ON_PAYMENT_CONFIRMATION',
        // Simples Nacional: só o ISS. Outro regime pede os demais tributos aqui.
        taxes: { retainIss: false, iss, pis: 0, cofins: 0, csll: 0, inss: 0, ir: 0 },
      });
    },
    assinatura: (id) => porId(AssinaturaAsaas, '/subscriptions', id),
    async cobrancasDaAssinatura(id) {
      const pagina = await porId(lista(CobrancaAsaas), '/subscriptions', id, '/payments?limit=100');
      return pagina?.data ?? [];
    },
    cobranca: (id) => porId(CobrancaAsaas, '/payments', id),
    async pixCopiaECola(id) {
      const qr = await porId(z.looseObject({ payload: z.string() }), '/payments', id, '/pixQrCode');
      return qr?.payload ?? null;
    },
    nota: (id) => porId(NotaAsaas, '/invoices', id),
  };
}
