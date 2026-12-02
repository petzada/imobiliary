// Asaas falso, em memória: os mesmos nomes, estados e eventos da API v3 para o que o produto usa
// (assinaturas, Pix, boleto, cartão, NFS-e e webhooks). Vale nos testes e no modo local. Os
// métodos em `simular` fazem o papel do pagador, da prefeitura e do tempo.
import { dayInSaoPaulo } from '@imobiliary/shared/format';

import {
  ErroAsaas,
  somarCiclo,
  type Asaas,
  type AssinaturaAsaas,
  type ClienteAsaas,
  type CobrancaAsaas,
  type ConfigNotaFiscal,
  type NotaAsaas,
  type Pagador,
  type TipoDeCobranca,
} from './gateway';

const SITE = 'https://sandbox.asaas.exemplo.test';

export interface EventoAsaas {
  id: string;
  event: string;
  dateCreated: string;
  payment?: CobrancaAsaas;
  subscription?: AssinaturaAsaas;
  invoice?: NotaAsaas;
}

type Cliente = ClienteAsaas & Pagador;

export function asaasFalso({ agora = () => new Date() } = {}) {
  const clientes = new Map<string, Cliente>();
  const assinaturas = new Map<string, AssinaturaAsaas>();
  const cobrancas = new Map<string, CobrancaAsaas>();
  const notas = new Map<string, NotaAsaas>();
  const fiscais = new Map<string, ConfigNotaFiscal>();
  let fila: EventoAsaas[] = [];

  const novoId = (prefixo: string) => `${prefixo}_${crypto.randomUUID().replaceAll('-', '')}`;
  const momento = () => agora().toISOString().slice(0, 19).replace('T', ' ');
  const hoje = () => dayInSaoPaulo(agora());
  // Cópias: quem recebe não altera o estado do "servidor", e o evento guarda o retrato da hora.
  const copia = <T>(valor: T): T => structuredClone(valor);

  function emitir(event: string, recurso: Omit<EventoAsaas, 'id' | 'event' | 'dateCreated'>) {
    fila.push({ id: novoId('evt'), event, dateCreated: momento(), ...copia(recurso) });
  }

  function exigir<T>(mapa: Map<string, T>, id: string): T {
    const achado = mapa.get(id);
    if (!achado) throw new ErroAsaas(404);
    return achado;
  }

  const buscar = <T>(mapa: Map<string, T>, id: string) => {
    const achado = mapa.get(id);
    return Promise.resolve(achado ? copia(achado) : null);
  };

  const daAssinatura = (id: string) => [...cobrancas.values()].filter((c) => c.subscription === id);

  /** O Asaas cria a cobrança e já avança o próximo vencimento. */
  function gerarCobranca(assinatura: AssinaturaAsaas) {
    const id = novoId('pay');
    const dueDate = assinatura.nextDueDate!;
    const cobranca: CobrancaAsaas = {
      id,
      subscription: assinatura.id,
      billingType: assinatura.billingType,
      status: 'PENDING',
      value: assinatura.value,
      dueDate,
      invoiceUrl: `${SITE}/i/${id}`,
      deleted: false,
    };
    cobrancas.set(id, cobranca);
    assinatura.nextDueDate = somarCiclo(dueDate, assinatura.cycle);
    emitir('PAYMENT_CREATED', { payment: cobranca });
    return cobranca;
  }

  function mudar(id: string, status: string, evento: string, dados: Partial<CobrancaAsaas> = {}) {
    const cobranca = exigir(cobrancas, id);
    Object.assign(cobranca, dados, { status });
    emitir(evento, { payment: cobranca });
    return cobranca;
  }

  const notaDa = (cobrancaId: string) => [...notas.values()].find((n) => n.payment === cobrancaId);

  function mudarNota(cobrancaId: string, evento: string, dados: Partial<NotaAsaas>) {
    const nota = notaDa(cobrancaId);
    if (!nota) throw new ErroAsaas(404);
    Object.assign(nota, dados);
    emitir(evento, { invoice: nota });
  }

  const api: Asaas = {
    clientePorReferencia: (referencia) => {
      const achado = [...clientes.values()].find((c) => c.externalReference === referencia);
      return Promise.resolve(achado ? copia(achado) : null);
    },
    criarCliente(dados) {
      if (!dados.name || !/^(\d{11}|\d{14})$/.test(dados.cpfCnpj)) {
        return Promise.reject(new ErroAsaas(400));
      }
      const cliente = { ...dados, id: novoId('cus') };
      clientes.set(cliente.id, cliente);
      return Promise.resolve(copia(cliente));
    },
    assinaturaPorReferencia: (referencia) => {
      const achada = [...assinaturas.values()].find(
        (a) => a.externalReference === referencia && !a.deleted,
      );
      return Promise.resolve(achada ? copia(achada) : null);
    },
    criarAssinatura(dados) {
      if (!clientes.has(dados.customer) || dados.value <= 0 || dados.nextDueDate < hoje()) {
        return Promise.reject(new ErroAsaas(400));
      }
      const assinatura = { ...dados, id: novoId('sub'), status: 'ACTIVE', deleted: false };
      assinaturas.set(assinatura.id, assinatura);
      emitir('SUBSCRIPTION_CREATED', { subscription: assinatura });
      gerarCobranca(assinatura);
      return Promise.resolve(copia<AssinaturaAsaas>(assinatura));
    },
    atualizarAssinatura(id, mudanca) {
      const assinatura = exigir(assinaturas, id);
      Object.assign(assinatura, mudanca);
      emitir('SUBSCRIPTION_UPDATED', { subscription: assinatura });
      for (const c of daAssinatura(id)) {
        if (c.deleted || !['PENDING', 'OVERDUE'].includes(c.status)) continue;
        const { billingType, value } = assinatura;
        mudar(c.id, c.status, 'PAYMENT_UPDATED', { billingType, value });
      }
      return Promise.resolve(copia(assinatura));
    },
    removerAssinatura(id) {
      const assinatura = exigir(assinaturas, id);
      Object.assign(assinatura, { deleted: true, status: 'INACTIVE' });
      emitir('SUBSCRIPTION_DELETED', { subscription: assinatura });
      for (const c of daAssinatura(id)) {
        if (['PENDING', 'OVERDUE'].includes(c.status)) {
          mudar(c.id, c.status, 'PAYMENT_DELETED', { deleted: true });
        }
      }
      return Promise.resolve();
    },
    configurarNotaFiscal(id, config) {
      exigir(assinaturas, id);
      fiscais.set(id, config);
      return Promise.resolve();
    },
    assinatura: (id) => buscar(assinaturas, id),
    cobrancasDaAssinatura: (id) => Promise.resolve(copia(daAssinatura(id))),
    cobranca: (id) => buscar(cobrancas, id),
    pixCopiaECola: (id) =>
      Promise.resolve(
        cobrancas.get(id)?.billingType === 'PIX' ? `00020126-pix-de-teste-${id}` : null,
      ),
    nota: (id) => buscar(notas, id),
  };

  const simular = {
    /** O pagador quita na fatura. Cartão confirma antes de o dinheiro cair; Pix cai na hora. */
    pagar(id: string) {
      const cobranca = exigir(cobrancas, id);
      if (cobranca.deleted) throw new ErroAsaas(400);
      const tipo = cobranca.billingType as TipoDeCobranca;
      const dados = { confirmedDate: hoje(), clientPaymentDate: hoje() };
      if (tipo !== 'PIX') mudar(id, 'CONFIRMED', 'PAYMENT_CONFIRMED', dados);
      if (tipo !== 'CREDIT_CARD') {
        mudar(id, 'RECEIVED', 'PAYMENT_RECEIVED', { ...dados, paymentDate: hoje() });
      }
      if (fiscais.has(cobranca.subscription!) && !notaDa(id)) {
        const nota: NotaAsaas = { id: novoId('inv'), payment: id, status: 'SCHEDULED' };
        notas.set(nota.id, nota);
        emitir('INVOICE_CREATED', { invoice: nota });
      }
    },
    vencer: (id: string) => void mudar(id, 'OVERDUE', 'PAYMENT_OVERDUE'),
    estornar: (id: string) => void mudar(id, 'REFUNDED', 'PAYMENT_REFUNDED'),
    /** Próxima cobrança do ciclo. */
    renovar: (assinaturaId: string) => gerarCobranca(exigir(assinaturas, assinaturaId)).id,
    autorizarNota: (cobrancaId: string) =>
      mudarNota(cobrancaId, 'INVOICE_AUTHORIZED', {
        status: 'AUTHORIZED',
        pdfUrl: `${SITE}/nfse/${cobrancaId}.pdf`,
      }),
    cancelarNota: (cobrancaId: string) =>
      mudarNota(cobrancaId, 'INVOICE_CANCELED', { status: 'CANCELED' }),
  };

  return {
    ...api,
    simular,
    notaFiscalDe: (assinaturaId: string) => fiscais.get(assinaturaId),
    totais: () => ({ clientes: clientes.size, assinaturas: assinaturas.size }),
    /** Webhooks pendentes, na ordem em que aconteceram; a fila é esvaziada. */
    eventos(): EventoAsaas[] {
      const pendentes = fila;
      fila = [];
      return pendentes;
    },
  };
}

export type AsaasFalso = ReturnType<typeof asaasFalso>;
