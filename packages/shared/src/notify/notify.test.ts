// Regras de envio, textos, preferências e e-mail (E11-04), sem rede.
import { describe, expect, it } from 'vitest';

import { Notice, NOTICE_PRODUCERS, type NoticeModel } from '../contracts';
import { FalhaDeEnvio, type Mensagem } from './canal';
import { emailResend } from './email';
import { type DadosDoAviso, nomeSeguro, redigir } from './modelos';
import { type Alvo, canaisDeReserva, MODELOS_NO_WHATSAPP, planejarCanais } from './politica';
import { lerPreferencias, preferenciasParaGravar } from './preferencias';
import type { PedidoHttp } from './web';

const tudo = { whatsapp: true, email: true, push: true, resumoDiario: false };
const nada = { whatsapp: false, email: false, push: false, resumoDiario: false };
const alvo: Alvo = {
  publico: 'membro',
  preferencias: tudo,
  telefone: true,
  email: true,
  aparelhos: true,
};

describe('canais de cada aviso', () => {
  it('o lead sai pelos três', () => {
    expect(planejarCanais('lead_novo', alvo)).toEqual(['whatsapp', 'email', 'push']);
  });

  it('WhatsApp só com opt-in, telefone, conta e aviso transacional', () => {
    const sem = (parte: Partial<Alvo>, modelo: NoticeModel = 'lead_novo') =>
      planejarCanais(modelo, { ...alvo, ...parte });
    expect(sem({ preferencias: { ...tudo, whatsapp: false } })).not.toContain('whatsapp');
    expect(sem({ telefone: false })).not.toContain('whatsapp');
    expect(sem({ publico: 'externo' })).toEqual(['email']);
    expect(sem({ publico: 'plataforma' })).toEqual(['email']);
    for (const modelo of ['reajuste_anual', 'teste_terminando', 'cobranca_atrasada'] as const) {
      expect(MODELOS_NO_WHATSAPP).not.toContain(modelo);
    }
  });

  it('quem desligou tudo ainda recebe o lead por e-mail', () => {
    expect(planejarCanais('lead_novo', { ...alvo, preferencias: nada })).toEqual(['email']);
  });

  it('o resumo diário é opcional', () => {
    expect(planejarCanais('resumo_diario', alvo)).toEqual([]);
    const ligado = { ...alvo, preferencias: { ...tudo, resumoDiario: true } };
    expect(planejarCanais('resumo_diario', ligado)).toEqual(['email']);
  });

  it('a reserva do WhatsApp é e-mail e notificação, se houver destino', () => {
    expect(canaisDeReserva({ ...alvo, preferencias: nada })).toEqual(['email', 'push']);
    expect(canaisDeReserva({ ...alvo, aparelhos: false })).toEqual(['email']);
  });
});

const amostras: Record<NoticeModel, object> = {
  boas_vindas: {},
  creci_aprovado: {},
  creci_recusado: { motivo: 'Número não encontrado' },
  confirmar_disponibilidade: { listingId: 'imovel-1' },
  anuncio_pausado: { listingId: 'imovel-1' },
  mapa_3d_pronto: { codigoIbge: '3547809' },
  lead_novo: { leadId: 'lead-1', listingId: 'imovel-1' },
  visita_pedida: { visitId: 'visita-1' },
  visita_confirmacao: { visitId: 'visita-1' },
  denuncia_recebida: { reportId: 'denuncia-1', listingId: 'imovel-1' },
  resumo_diario: { dia: '2026-12-01' },
  whatsapp_desconectado: { desde: '2026-12-02T12:00:00Z' },
  convite_equipe: { invitationId: 'convite-1' },
  importacao_pronta: { importJobId: 'importacao-1' },
  exportacao_pronta: { exportJobId: 'exportacao-1' },
  teste_terminando: { diasRestantes: 3 },
  cobranca_atrasada: { invoiceId: 'fatura-1', diasAtraso: 5 },
  vitrine_pausada: {},
  reajuste_anual: { vigenciaEm: '2027-01-01' },
  creci_atrasado: { orgId: 'org-1' },
  moderacao: { listingId: null, acao: 'pedir_correcao', motivo: 'Preço errado' },
  dominio_ativo: { domainId: 'dominio-1' },
  codigo_verificacao: { codigo: '123456' },
  pedido_titular: { privacyRequestId: 'pedido-1' },
};
const aviso = (modelo: NoticeModel) => Notice.parse({ modelo, ...amostras[modelo] });

const dados: DadosDoAviso = {
  organizacao: 'Imobiliária Exemplo',
  imovel: 'Casa na Vila Assunção',
  interessado: 'Maria Visitante',
  visita: { dia: '2026-12-05', periodo: 'manha', horario: null, status: 'solicitada' },
  token: 'token-da-visita',
  vitrine: 'https://exemplo.imobiliary.com.br',
};
const painel = 'https://imobiliary.com.br/';

describe('textos', () => {
  it('todo aviso do contrato tem texto', () => {
    for (const modelo of Object.keys(NOTICE_PRODUCERS) as NoticeModel[]) {
      const mensagem = redigir('chave', aviso(modelo), 'membro', dados, painel);
      expect(mensagem.assunto, modelo).toBeTruthy();
      expect(mensagem.texto, modelo).not.toContain('undefined');
      expect(mensagem.curta, modelo).not.toContain('undefined');
      expect(mensagem.push.caminho, modelo).toMatch(/^\//);
      expect(mensagem.curta.length, modelo).toBeLessThan(900);
    }
  });

  it('o lead leva nome, imóvel e link do painel (RF-52)', () => {
    const { curta, texto, push } = redigir('c', aviso('lead_novo'), 'membro', dados, painel);
    for (const corpo of [curta, texto]) {
      expect(corpo).toContain('Maria Visitante');
      expect(corpo).toContain('Casa na Vila Assunção');
      expect(corpo).toContain('https://imobiliary.com.br/leads?lead=lead-1');
    }
    expect(push).toEqual({
      titulo: 'Novo contato',
      texto: 'Maria Visitante quer falar sobre Casa na Vila Assunção.',
      caminho: '/leads?lead=lead-1',
    });
  });

  it('o visitante recebe o link de confirmação na vitrine, sem o painel', () => {
    const { texto } = redigir('c', aviso('visita_confirmacao'), 'externo', dados, painel);
    expect(texto).toContain('https://exemplo.imobiliary.com.br/visita/token-da-visita');
    expect(texto).not.toContain('/visitas?');
  });

  it('não repassa link de visitante pelo número da plataforma', () => {
    for (const nome of ['Veja golpe.com agora', 'http://x.io', 'www.premio', 'a@exemplo.test']) {
      expect(nomeSeguro(nome), nome).toBeNull();
    }
    expect(nomeSeguro('João\nda  Silva Jr.')).toBe('João da Silva Jr.');
    const sujo = { ...dados, interessado: 'Clique https://golpe.test' };
    expect(redigir('c', aviso('lead_novo'), 'membro', sujo, painel).curta).not.toContain('golpe');
  });
});

describe('preferências', () => {
  it('WhatsApp nasce desligado; e-mail e notificação, ligados', () => {
    const conta = { avisoWhatsappOptin: false, preferenciasNotificacao: null };
    expect(lerPreferencias(conta)).toEqual({
      whatsapp: false,
      email: true,
      push: true,
      resumoDiario: false,
    });
  });

  it('grava só o que muda e ignora lixo', () => {
    const conta = { avisoWhatsappOptin: true, preferenciasNotificacao: { push: false, x: 1 } };
    expect(preferenciasParaGravar(conta, { resumoDiario: true })).toEqual({
      email: true,
      push: false,
      resumoDiario: true,
    });
  });
});

const mensagem: Mensagem = {
  chave: 'aviso-abc',
  assunto: 'Novo contato',
  texto: 'Corpo',
  curta: 'Curta',
  link: null,
  push: { titulo: 't', texto: 'x', caminho: '/leads' },
};
const destino = { email: 'corretor@exemplo.test' };

function resend(status: number, corpo: object = { id: 're_1' }) {
  const pedidos: { url: string; pedido: PedidoHttp }[] = [];
  const canal = emailResend({
    apiKey: 'chave-de-teste',
    remetente: 'Imobiliary <avisos@exemplo.test>',
    buscar: (url, pedido) => {
      pedidos.push({ url, pedido });
      const ok = status < 300;
      return Promise.resolve({ ok, status, json: () => Promise.resolve(corpo) });
    },
  });
  return { canal, pedidos };
}

describe('e-mail pelo Resend', () => {
  it('envia com chave de idempotência', async () => {
    const { canal, pedidos } = resend(200);
    await expect(canal.enviar(destino, mensagem)).resolves.toEqual({
      resultado: 'enviado',
      externoId: 're_1',
    });
    const [{ url, pedido }] = pedidos as [(typeof pedidos)[number]];
    expect(url).toBe('https://api.resend.com/emails');
    expect(pedido.headers).toMatchObject({ 'idempotency-key': 'aviso-abc' });
    expect(JSON.parse(pedido.body as string)).toMatchObject({
      to: ['corretor@exemplo.test'],
      subject: 'Novo contato',
      text: 'Corpo',
    });
  });

  it.each([
    [409, true],
    [429, true],
    [503, true],
    [422, false],
  ])('status %i vira falha sem dado pessoal', async (status, temporaria) => {
    const falha = resend(status, { message: destino.email }).canal.enviar(destino, mensagem);
    await expect(falha).rejects.toBeInstanceOf(FalhaDeEnvio);
    await expect(falha).rejects.toMatchObject({ codigo: `resend_${status}`, temporaria });
    await expect(falha).rejects.not.toThrow(/exemplo/);
  });

  it('rede caída é temporária e não repete o erro original', async () => {
    const canal = emailResend({
      apiKey: 'k',
      remetente: 'r',
      buscar: () => Promise.reject(new Error(`falhou para ${destino.email}`)),
    });
    await expect(canal.enviar(destino, mensagem)).rejects.toMatchObject({
      codigo: 'sem_resposta',
      temporaria: true,
    });
  });
});
