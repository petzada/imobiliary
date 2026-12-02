// Texto de cada aviso do contrato (`notify.send`), em pt-BR e curto. Só entram os dados que o
// aviso precisa; o que veio de visitante é limpo antes (o número da plataforma não pode repassar
// link de terceiro).
import type { Notice, ReportReason, VisitPeriod, VisitStatus } from '../contracts';
import { formatDate, formatDateTime } from '../format/date';
import { VISIT_PERIOD_LABELS } from '../format/labels';
import type { Mensagem } from './canal';
import type { Publico } from './politica';

/** O que o consumidor leu do banco. Cada modelo usa só o que lhe cabe. */
export interface DadosDoAviso {
  organizacao?: string;
  imovel?: string;
  /** Nome informado pelo visitante; `null` no lead de WhatsApp (RF-50). */
  interessado?: string | null;
  visita?: { dia: string; periodo: VisitPeriod; horario: string | null; status: VisitStatus };
  motivoDenuncia?: ReportReason;
  municipio?: string;
  resumo?: { leads: number; visitas: number };
  importacao?: { importados: number; total: number };
  dominio?: string;
  /** Segredo de link (confirmação de visita, convite): só entra no endereço. */
  token?: string;
  /** Vitrine da organização, para o link do visitante. */
  vitrine?: string;
}

/** Caminhos que outras issues atendem; mudou a tela, mude aqui. */
export const CAMINHOS = {
  /** E11-06: página sem login em que o visitante confirma a visita. */
  confirmarVisita: (token: string) => `/visita/${encodeURIComponent(token)}`,
  /** E12-01: aceite do convite (`team.accept`). */
  convite: (token: string) => `/convite/${encodeURIComponent(token)}`,
};

const MOTIVOS: Record<ReportReason, string> = {
  indisponivel: 'imóvel indisponível',
  informacao_errada: 'informação errada',
  suspeita_golpe: 'suspeita de golpe',
};

const ACOES = {
  pedir_correcao: 'Corrija o anúncio',
  pausar_anuncio: 'Anúncio pausado',
  suspender_organizacao: 'Conta suspensa',
} as const;

const PARECE_LINK = /(:\/\/|www\.|[a-z0-9-]\.(com|net|org|br|io|me|ly|app|link|xyz|top)\b|@)/i;

/** Uma linha, sem controle e com tamanho limitado. */
const linha = (valor: string, max: number) => {
  const limpo = valor
    .replace(/[\p{Cc}\p{Cf}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return limpo.length > max ? `${limpo.slice(0, max - 1)}…` : limpo;
};

/** Nome digitado por visitante: com cara de link ou e-mail, não é repassado. */
export const nomeSeguro = (nome: string | null | undefined): string | null => {
  const limpo = nome ? linha(nome, 60) : '';
  return limpo && !PARECE_LINK.test(limpo) ? limpo : null;
};

interface Redacao {
  titulo: string;
  frase: string;
  /** Tela do painel, ou endereço completo para quem não tem conta; `null` sem link. */
  caminho: string | null;
}

const comId = (tela: string, nome: string, id: string) => `${tela}?${nome}=${id}`;

function redacao(aviso: Notice, publico: Publico, dados: DadosDoAviso): Redacao {
  const imovel = dados.imovel ? linha(dados.imovel, 80) : 'seu imóvel';
  const organizacao = dados.organizacao ? linha(dados.organizacao, 80) : 'Imobiliary';
  const interessado = nomeSeguro(dados.interessado);
  const r = (titulo: string, frase: string, caminho: string | null): Redacao => ({
    titulo,
    frase,
    caminho,
  });
  const { visita } = dados;
  const quando = visita
    ? `${formatDate(visita.dia)}, ${
        visita.horario ?? VISIT_PERIOD_LABELS[visita.periodo].toLowerCase()
      }`
    : '';

  switch (aviso.modelo) {
    case 'boas_vindas':
      return r('Boas-vindas ao Imobiliary', 'Sua conta está criada.', '/painel');
    case 'creci_aprovado':
      return r('CRECI aprovado', 'Sua vitrine está liberada.', '/painel');
    case 'creci_recusado':
      return r('CRECI recusado', `Motivo: ${linha(aviso.motivo, 500)}`, '/painel');
    case 'confirmar_disponibilidade':
      return r(
        'Confirme a disponibilidade',
        `${imovel} ainda está disponível?`,
        comId('/imoveis', 'imovel', aviso.listingId),
      );
    case 'anuncio_pausado':
      return r(
        'Anúncio pausado',
        `${imovel} foi pausado por falta de confirmação.`,
        comId('/imoveis', 'imovel', aviso.listingId),
      );
    case 'mapa_3d_pronto':
      return r(
        'Mapa 3D pronto',
        `O mapa 3D de ${dados.municipio ?? 'sua cidade'} está no ar.`,
        '/imoveis',
      );
    case 'lead_novo':
      return r(
        'Novo contato',
        interessado
          ? `${interessado} quer falar sobre ${imovel}.`
          : `Novo contato sobre ${imovel}.`,
        comId('/leads', 'lead', aviso.leadId),
      );
    case 'visita_pedida':
      return r(
        'Pedido de visita',
        `${interessado ?? 'Um interessado'} pediu visita a ${imovel}: ${quando}.`,
        comId('/visitas', 'visita', aviso.visitId),
      );
    case 'visita_confirmacao':
      if (publico !== 'membro') {
        return r(
          'Confirme sua visita',
          `${organizacao} marcou sua visita a ${imovel}: ${quando}.`,
          dados.vitrine && dados.token
            ? `${dados.vitrine}${CAMINHOS.confirmarVisita(dados.token)}`
            : null,
        );
      }
      return r(
        visita?.status === 'confirmada'
          ? 'Visita confirmada'
          : visita?.status === 'cancelada'
            ? 'Visita cancelada'
            : 'Visita atualizada',
        `${interessado ?? 'Interessado'}, ${imovel}: ${quando}.`,
        comId('/visitas', 'visita', aviso.visitId),
      );
    case 'denuncia_recebida':
      return r(
        'Denúncia de anúncio',
        `${imovel}: ${dados.motivoDenuncia ? MOTIVOS[dados.motivoDenuncia] : 'confira o anúncio'}.`,
        comId('/imoveis', 'imovel', aviso.listingId),
      );
    case 'resumo_diario': {
      const { leads = 0, visitas = 0 } = dados.resumo ?? {};
      return r(
        `Resumo de ${formatDate(aviso.dia)}`,
        `Contatos novos: ${leads}. Visitas pedidas: ${visitas}.`,
        '/leads',
      );
    }
    case 'whatsapp_desconectado':
      return r(
        'WhatsApp dos avisos com falha',
        `Sem entrega pelo WhatsApp desde ${formatDateTime(aviso.desde)}. E-mail e notificação continuam.`,
        '/admin',
      );
    case 'convite_equipe':
      return r(
        `Convite de ${organizacao}`,
        `Você foi convidado para a equipe de ${organizacao}.`,
        dados.token ? CAMINHOS.convite(dados.token) : null,
      );
    case 'importacao_pronta': {
      const { importados = 0, total = 0 } = dados.importacao ?? {};
      return r(
        'Importação concluída',
        `${importados} de ${total} imóveis importados.`,
        comId('/importar', 'importacao', aviso.importJobId),
      );
    }
    case 'exportacao_pronta':
      return r('Exportação pronta', 'Seu arquivo está disponível.', '/importar');
    case 'teste_terminando':
      return r(
        'Teste grátis acabando',
        aviso.diasRestantes > 0 ? `Faltam ${aviso.diasRestantes} dias.` : 'O teste termina hoje.',
        '/plano',
      );
    case 'cobranca_atrasada':
      return r('Fatura em atraso', `Vencida há ${aviso.diasAtraso} dias.`, '/plano');
    case 'vitrine_pausada':
      return r('Vitrine pausada', 'Regularize o plano para voltar ao ar.', '/plano');
    case 'reajuste_anual':
      return r(
        'Reajuste anual',
        `O preço do plano muda em ${formatDate(aviso.vigenciaEm)}.`,
        '/plano',
      );
    case 'creci_atrasado':
      return r('CRECI na fila há mais de 1 dia útil', `${organizacao} aguarda análise.`, '/admin');
    case 'moderacao':
      return r(
        ACOES[aviso.acao],
        `${aviso.listingId ? `${imovel}. ` : ''}Motivo: ${linha(aviso.motivo, 500)}`,
        aviso.listingId ? comId('/imoveis', 'imovel', aviso.listingId) : '/painel',
      );
    case 'dominio_ativo':
      return r('Domínio ativo', `${dados.dominio ?? 'Seu domínio'} está no ar.`, '/dominio');
    case 'codigo_verificacao':
      return r(
        'Seu código de verificação',
        `Código: ${aviso.codigo}. Se você não pediu, ignore.`,
        null,
      );
    case 'pedido_titular':
      return r('Pedido de titular de dados', 'Responda dentro do prazo.', '/painel');
  }
}

/** `chave`: a de idempotência do envio. `painel`: origem do domínio raiz. */
export function redigir(
  chave: string,
  aviso: Notice,
  publico: Publico,
  dados: DadosDoAviso,
  painel: string,
): Mensagem {
  const { titulo, frase, caminho } = redacao(aviso, publico, dados);
  const link = caminho?.startsWith('/') ? `${painel.replace(/\/+$/, '')}${caminho}` : caminho;
  const corpo = (separador: string, partes: (string | null)[]) =>
    partes.filter(Boolean).join(separador);
  return {
    chave,
    link,
    assunto: linha(
      publico === 'membro' && dados.imovel ? `${titulo}: ${dados.imovel}` : titulo,
      150,
    ),
    texto: corpo('\n\n', [frase, link, 'Imobiliary']),
    curta: corpo('\n', [`${titulo} (Imobiliary)`, frase, link]),
    push: {
      titulo,
      texto: linha(frase, 300),
      caminho: caminho?.startsWith('/') ? caminho : '/painel',
    },
  };
}
