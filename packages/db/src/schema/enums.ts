// Enums do banco. Os que são parte das entidades vêm dos contratos (`@imobiliary/shared`),
// para não divergirem; os demais são internos do banco.
import {
  AccountStatus,
  Consent,
  ConsentPurpose,
  CreciType,
  ImportSource,
  LeadEventType,
  LeadOrigin,
  LeadRoutingRule,
  LeadStatus,
  ListingStatus,
  ListingType,
  LocationLevel,
  MemberRole,
  NearbyCategory,
  OrgType,
  PhotoStatus,
  Purpose,
  RoomType,
  VisitPeriod,
  VisitStatus,
} from '@imobiliary/shared/contracts';
import { pgEnum } from 'drizzle-orm/pg-core';

const doContrato = <T extends string>(name: string, contract: { options: T[] }) =>
  pgEnum(name, contract.options as [T, ...T[]]);

export const orgTipo = doContrato('org_tipo', OrgType);
export const creciTipo = doContrato('creci_tipo', CreciType);
export const regraLeads = doContrato('regra_leads', LeadRoutingRule);
export const statusConta = doContrato('status_conta', AccountStatus);
export const papel = doContrato('papel', MemberRole);
export const listingStatus = doContrato('listing_status', ListingStatus);
export const finalidade = doContrato('finalidade', Purpose);
export const imovelTipo = doContrato('imovel_tipo', ListingType);
export const nivelLocalizacao = doContrato('nivel_localizacao', LocationLevel);
export const importOrigem = doContrato('import_origem', ImportSource);
export const fotoStatus = doContrato('foto_status', PhotoStatus);
export const comodo = doContrato('comodo', RoomType);
export const poiCategoria = doContrato('poi_categoria', NearbyCategory);
export const leadOrigem = doContrato('lead_origem', LeadOrigin);
export const leadStatus = doContrato('lead_status', LeadStatus);
export const leadEventoTipo = doContrato('lead_evento_tipo', LeadEventType);
export const visitaPeriodo = doContrato('visita_periodo', VisitPeriod);
export const visitaStatus = doContrato('visita_status', VisitStatus);
export const consentimentoFinalidade = doContrato('consentimento_finalidade', ConsentPurpose);
export const titularTipo = doContrato('titular_tipo', Consent.shape.titularTipo);

/** Valores definidos pelo plugin de organizações do Better Auth. */
export const conviteStatus = pgEnum('convite_status', [
  'pending',
  'accepted',
  'rejected',
  'canceled',
]);
export const dominioTipo = pgEnum('dominio_tipo', ['subdominio', 'proprio']);
export const dominioStatus = pgEnum('dominio_status', ['pendente', 'verificando', 'ativo', 'erro']);
export const denunciaMotivo = pgEnum('denuncia_motivo', [
  'indisponivel',
  'informacao_errada',
  'suspeita_golpe',
]);
export const denunciaStatus = pgEnum('denuncia_status', ['aberta', 'resolvida', 'arquivada']);
export const pedidoTitularTipo = pgEnum('pedido_titular_tipo', [
  'acesso',
  'correcao',
  'exclusao',
  'portabilidade',
]);
export const pedidoTitularStatus = pgEnum('pedido_titular_status', [
  'aguardando_verificacao',
  'aberto',
  'resolvido',
  'recusado',
]);
/** Situação de trabalhos assíncronos (importação, exportação, IA). */
export const jobStatus = pgEnum('job_status', ['pendente', 'processando', 'concluido', 'erro']);
export const importItemStatus = pgEnum('import_item_status', ['importado', 'aviso', 'erro']);
export const feedFormato = pgEnum('feed_formato', ['vrsync']);
export const exportTipo = pgEnum('export_tipo', ['completa', 'feed']);
export const aiTipo = pgEnum('ai_tipo', ['texto', 'fotos']);
export const plano = pgEnum('plano', ['corretor', 'imobiliaria']);
export const cobrancaCiclo = pgEnum('cobranca_ciclo', ['mensal', 'anual']);
export const formaPagamento = pgEnum('forma_pagamento', ['pix', 'boleto', 'cartao']);
export const assinaturaStatus = pgEnum('assinatura_status', [
  'pendente',
  'ativa',
  'inadimplente',
  'cancelada',
]);
export const faturaStatus = pgEnum('fatura_status', [
  'pendente',
  'paga',
  'vencida',
  'cancelada',
  'estornada',
]);
export const coberturaStatus = pgEnum('cobertura_status', ['fila', 'gerando', 'publicado', 'erro']);
export const avisoCanal = pgEnum('aviso_canal', ['whatsapp', 'email', 'push']);
export const avisoStatus = pgEnum('aviso_status', ['pendente', 'enviado', 'entregue', 'falhou']);
export const creciDecisao = pgEnum('creci_decisao', ['aprovado', 'recusado']);
export const eventoUso = pgEnum('evento_uso', [
  'vitrine_view',
  'listing_open',
  'contact_click',
  'share',
]);
