// Quem recebe um aviso e o que o texto precisa, lido do banco com o papel de jobs (RLS): tudo no
// escopo da organização da mensagem, então um id de outra organização não é encontrado.
import {
  type Database,
  domain,
  importJob,
  invitation,
  lead,
  listing,
  membership,
  municipalityCoverage,
  organization,
  pushSubscription,
  report,
  type Transaction,
  user,
  visit,
  withJob,
} from '@imobiliary/db';
import type { Notice, Notification, Recipient } from '@imobiliary/shared/contracts';
import { type DadosDoAviso, lerPreferencias, type Publico } from '@imobiliary/shared/notify';
import { and, count, eq, inArray, sql, type SQLWrapper } from 'drizzle-orm';

export type Escopo = { orgId: string } | 'global';

export interface Aparelho {
  id: string;
  endpoint: string;
  chaves: { p256dh: string; auth: string };
}

export interface Destinatario {
  /** Estável entre reentregas: entra na chave de idempotência. Sem dado pessoal. */
  chave: string;
  publico: Publico;
  userId: string | null;
  preferencias: ReturnType<typeof lerPreferencias>;
  telefone: string | null;
  email: string | null;
  aparelhos: Aparelho[];
  dados: DadosDoAviso;
}

export interface Pedido {
  escopo: Escopo;
  /** Lead de que o aviso trata, para o histórico. */
  leadId: string | null;
  destinatarios: Destinatario[];
}

interface Assunto {
  leadId: string | null;
  dados: DadosDoAviso;
  /** Só do visitante ligado ao aviso. */
  emailDoLead?: string | null;
}

const GESTORES = ['owner', 'admin'] as const;

/** `https://{slug}.dominio` a partir da origem do painel (D16). */
const vitrine = (painel: string, slug: string) =>
  painel
    .replace(/^(https?:\/\/)(www\.)?/, (_, esquema: string) => `${esquema}${slug}.`)
    .replace(/\/+$/, '');

const semPreferencias = lerPreferencias({
  avisoWhatsappOptin: false,
  preferenciasNotificacao: null,
});

const externo = (chave: string, email: string | null, dados: DadosDoAviso): Destinatario => ({
  chave,
  publico: 'externo',
  userId: null,
  preferencias: semPreferencias,
  telefone: null,
  email,
  aparelhos: [],
  dados,
});

/** Nome de exibição do imóvel: o título, ou o código. */
async function imovel(tx: Transaction, listingId: string) {
  const [linha] = await tx
    .select({ titulo: listing.titulo, codigo: listing.codigo })
    .from(listing)
    .where(eq(listing.id, listingId));
  return linha && (linha.titulo?.trim() || `imóvel ${linha.codigo}`);
}

async function doLead(tx: Transaction, leadId: string) {
  const [linha] = await tx
    .select({
      nome: lead.nome,
      email: lead.email,
      listingId: lead.listingId,
      anonimizadoEm: lead.anonimizadoEm,
    })
    .from(lead)
    .where(eq(lead.id, leadId));
  return linha && !linha.anonimizadoEm ? linha : undefined;
}

async function daVisita(tx: Transaction, visitId: string) {
  const [linha] = await tx.select().from(visit).where(eq(visit.id, visitId));
  return linha;
}

/**
 * O que o aviso cita, na organização. `null`: o assunto não existe mais (apagado, anonimizado ou
 * de outra organização) e não há o que enviar.
 */
async function assunto(tx: Transaction, aviso: Notice, painel: string): Promise<Assunto | null> {
  const [org] = await tx
    .select({
      nome: organization.nome,
      nomeVitrine: organization.nomeVitrine,
      slug: organization.slug,
    })
    .from(organization);
  if (!org) return null;
  const base: DadosDoAviso = {
    organizacao: org.nomeVitrine ?? org.nome,
    vitrine: vitrine(painel, org.slug),
  };
  const com = (dados: DadosDoAviso, extra: Omit<Assunto, 'dados' | 'leadId'> = {}) => ({
    leadId: null,
    ...extra,
    dados: { ...base, ...dados },
  });

  switch (aviso.modelo) {
    case 'lead_novo': {
      const contato = await doLead(tx, aviso.leadId);
      if (!contato) return null;
      const dados = { imovel: await imovel(tx, contato.listingId), interessado: contato.nome };
      return { ...com(dados), leadId: aviso.leadId };
    }
    case 'visita_pedida':
    case 'visita_confirmacao': {
      const pedida = await daVisita(tx, aviso.visitId);
      const contato = pedida && (await doLead(tx, pedida.leadId));
      if (!pedida || !contato) return null;
      const dados: DadosDoAviso = {
        imovel: await imovel(tx, pedida.listingId),
        interessado: contato.nome,
        visita: {
          dia: pedida.data,
          periodo: pedida.periodo,
          horario: pedida.horario,
          status: pedida.status,
        },
        token: pedida.tokenConfirmacao ?? undefined,
      };
      return { ...com(dados, { emailDoLead: contato.email }), leadId: pedida.leadId };
    }
    case 'denuncia_recebida': {
      const [denuncia] = await tx
        .select({ motivo: report.motivo })
        .from(report)
        .where(eq(report.id, aviso.reportId));
      if (!denuncia) return null;
      return com({ imovel: await imovel(tx, aviso.listingId), motivoDenuncia: denuncia.motivo });
    }
    case 'confirmar_disponibilidade':
    case 'anuncio_pausado': {
      const nome = await imovel(tx, aviso.listingId);
      return nome ? com({ imovel: nome }) : null;
    }
    case 'moderacao':
      return com(aviso.listingId ? { imovel: await imovel(tx, aviso.listingId) } : {});
    case 'mapa_3d_pronto': {
      const [cidade] = await tx
        .select({ nome: municipalityCoverage.nome })
        .from(municipalityCoverage)
        .where(eq(municipalityCoverage.codigoIbge, aviso.codigoIbge));
      return com({ municipio: cidade?.nome });
    }
    case 'importacao_pronta': {
      const [trabalho] = await tx
        .select({ importados: importJob.importados, total: importJob.total })
        .from(importJob)
        .where(eq(importJob.id, aviso.importJobId));
      return trabalho ? com({ importacao: trabalho }) : null;
    }
    case 'dominio_ativo': {
      const [linha] = await tx
        .select({ host: domain.host })
        .from(domain)
        .where(eq(domain.id, aviso.domainId));
      return linha ? com({ dominio: linha.host }) : null;
    }
    default:
      return com({});
  }
}

/** Contatos e visitas criados no dia (São Paulo); corretor conta só os atribuídos a ele. */
async function resumo(tx: Transaction, dia: string, soDe: string | null) {
  const noDia = (coluna: SQLWrapper) =>
    sql`(${coluna} AT TIME ZONE 'America/Sao_Paulo')::date = ${dia}::date`;
  const doCorretor = soDe ? eq(lead.atribuidoA, soDe) : undefined;
  const [leads] = await tx
    .select({ total: count() })
    .from(lead)
    .where(and(noDia(lead.criadoEm), doCorretor));
  const [visitas] = await tx
    .select({ total: count() })
    .from(visit)
    .innerJoin(lead, eq(lead.id, visit.leadId))
    .where(and(noDia(visit.criadoEm), doCorretor));
  return { leads: leads!.total, visitas: visitas!.total };
}

const camposDaConta = {
  userId: user.id,
  email: user.email,
  telefone: user.telefone,
  avisoWhatsappOptin: user.avisoWhatsappOptin,
  preferenciasNotificacao: user.preferenciasNotificacao,
};

type Conta = {
  userId: string;
  email: string;
  telefone: string | null;
  avisoWhatsappOptin: boolean;
  preferenciasNotificacao: Record<string, unknown> | null;
};

/** Telefone do perfil sem máscara nem +55; fora do formato brasileiro, não serve. */
const telefoneBr = (valor: string | null) => {
  const digitos = valor?.replace(/\D/g, '') ?? '';
  const local = digitos.length > 11 && digitos.startsWith('55') ? digitos.slice(2) : digitos;
  return /^[1-9]{2}(9\d{8}|[2-8]\d{7})$/.test(local) ? local : null;
};

const membro = (conta: Conta, aparelhos: Aparelho[], dados: DadosDoAviso): Destinatario => ({
  chave: conta.userId,
  publico: 'membro',
  userId: conta.userId,
  preferencias: lerPreferencias(conta),
  telefone: telefoneBr(conta.telefone),
  email: conta.email,
  aparelhos,
  dados,
});

/** Pessoas ativas da organização: uma (`usuario`) ou as que administram (`gestores`). */
async function membros(
  tx: Transaction,
  destinatario: Extract<Recipient, { tipo: 'usuario' | 'gestores' }>,
  aviso: Notice,
  dados: DadosDoAviso,
) {
  const contas = await tx
    .select({ ...camposDaConta, papel: membership.papel })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .where(
      and(
        eq(membership.orgId, destinatario.orgId),
        eq(membership.ativo, true),
        destinatario.tipo === 'usuario'
          ? eq(membership.userId, destinatario.userId)
          : inArray(membership.papel, [...GESTORES]),
      ),
    );
  if (contas.length === 0) return [];
  const aparelhos = await tx
    .select()
    .from(pushSubscription)
    .where(
      inArray(
        pushSubscription.userId,
        contas.map((conta) => conta.userId),
      ),
    );
  const lista: Destinatario[] = [];
  for (const conta of contas) {
    const gestor = (GESTORES as readonly string[]).includes(conta.papel);
    lista.push(
      membro(
        conta,
        aparelhos.filter((aparelho) => aparelho.userId === conta.userId),
        aviso.modelo === 'resumo_diario'
          ? { ...dados, resumo: await resumo(tx, aviso.dia, gestor ? null : conta.userId) }
          : dados,
      ),
    );
  }
  return lista;
}

/** Contas de administração da plataforma: só e-mail. */
const daPlataforma = (db: Database, dados: DadosDoAviso) =>
  withJob(db, 'global', async (tx) => {
    const contas = await tx.select(camposDaConta).from(user).where(eq(user.adminPlataforma, true));
    return contas.map((conta) => ({
      ...membro(conta, [], dados),
      publico: 'plataforma' as const,
      telefone: null,
    }));
  });

/** `painel`: origem do domínio raiz, para os links. */
export async function reunir(
  db: Database,
  { destinatario, aviso }: Notification,
  painel: string,
): Promise<Pedido> {
  if (destinatario.tipo === 'titular') {
    // Só e-mail: o número da plataforma fala apenas com quem tem conta e deu opt-in (RF-57).
    const { contato } = destinatario;
    const pessoa = externo('titular', contato.includes('@') ? contato : null, {});
    return { escopo: 'global', leadId: null, destinatarios: [pessoa] };
  }
  if (destinatario.tipo === 'plataforma') {
    const dados =
      aviso.modelo === 'creci_atrasado'
        ? await withJob(db, { orgId: aviso.orgId }, async (tx) =>
            assunto(tx, aviso, painel).then((a) => a?.dados ?? null),
          )
        : {};
    const destinatarios = dados ? await daPlataforma(db, dados) : [];
    return { escopo: 'global', leadId: null, destinatarios };
  }
  const escopo = { orgId: destinatario.orgId };
  return withJob(db, escopo, async (tx): Promise<Pedido> => {
    const nada = { escopo, leadId: null, destinatarios: [] };
    const sobre = await assunto(tx, aviso, painel);
    if (!sobre) return nada;
    const { leadId, dados } = sobre;
    const pedido = (destinatarios: Destinatario[]) => ({ escopo, leadId, destinatarios });
    if (destinatario.tipo === 'visitante') {
      // O e-mail é o do lead que o aviso cita, e só se for o mesmo do destinatário.
      if (leadId !== destinatario.leadId) return nada;
      const chave = `lead:${destinatario.leadId}`;
      return pedido([externo(chave, sobre.emailDoLead ?? null, dados)]);
    }
    if (destinatario.tipo === 'convidado') {
      if (aviso.modelo !== 'convite_equipe') return nada;
      const [convite] = await tx
        .select()
        .from(invitation)
        .where(and(eq(invitation.id, destinatario.invitationId), eq(invitation.status, 'pending')));
      if (!convite?.token || destinatario.invitationId !== aviso.invitationId) return nada;
      const chave = `convite:${convite.id}`;
      return pedido([externo(chave, convite.email, { ...dados, token: convite.token })]);
    }
    return pedido(await membros(tx, destinatario, aviso, dados));
  });
}
