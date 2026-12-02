// Leads, visitas e consentimento (PRD §11.1, RF-50 a RF-55, RNF-31).
import { z } from 'zod';

import { DateOnly, Email, Id, PersonName, PhoneBr, text, TimeOfDay, Timestamp } from './primitives';

export const LeadOrigin = z.enum(['whatsapp', 'visita', 'localizacao']);
export type LeadOrigin = z.infer<typeof LeadOrigin>;
export const LeadStatus = z.enum([
  'novo',
  'em_atendimento',
  'visita_marcada',
  'perdido',
  'fechado',
]);
export type LeadStatus = z.infer<typeof LeadStatus>;
export const LeadEventType = z.enum([
  'criacao',
  'status',
  'nota',
  'atribuicao',
  'aviso',
  'visita',
  'desbloqueio',
]);
export type LeadEventType = z.infer<typeof LeadEventType>;
export const VisitStatus = z.enum([
  'solicitada',
  'agendada',
  'confirmada',
  'cancelada',
  'realizada',
]);
export type VisitStatus = z.infer<typeof VisitStatus>;
export const VisitPeriod = z.enum(['manha', 'tarde', 'noite']);
export type VisitPeriod = z.infer<typeof VisitPeriod>;
export const ConsentPurpose = z.enum(['contato', 'marketing', 'aviso_whatsapp', 'termos', 'dpa']);
export type ConsentPurpose = z.infer<typeof ConsentPurpose>;

export const LEAD_NOTE_MAX = 2000;

const utmValue = z.string().max(200).optional();
export const Utm = z.strictObject({
  source: utmValue,
  medium: utmValue,
  campaign: utmValue,
  term: utmValue,
  content: utmValue,
});
export type Utm = z.infer<typeof Utm>;

/** Dados que o visitante informa para pedir visita ou ver o ponto exato (RF-51, RF-53). */
export const LeadContact = z.strictObject({ nome: PersonName, telefone: PhoneBr });
export type LeadContact = z.infer<typeof LeadContact>;

/** Marketing é opcional, separado e nasce desmarcado. */
export const ContactConsents = z.strictObject({
  contato: z.literal(true, 'Autorize o contato para continuar'),
  marketing: z.boolean().default(false),
  textoVersao: text(40),
});
export type ContactConsents = z.infer<typeof ContactConsents>;

export const Consent = z.object({
  id: Id,
  titularTipo: z.enum(['lead', 'usuario', 'org']),
  titularId: Id,
  finalidade: ConsentPurpose,
  textoVersao: text(40),
  concedidoEm: Timestamp,
  revogadoEm: Timestamp.nullable(),
});
export type Consent = z.infer<typeof Consent>;

/**
 * Contém dados pessoais: não registrar em log nem enviar à IA. O `ip_hash` fica só no banco.
 * Nome e telefone são `null` no lead de WhatsApp (RF-50) e depois de anonimizado.
 */
export const Lead = z.object({
  id: Id,
  orgId: Id,
  listingId: Id,
  nome: PersonName.nullable(),
  telefone: PhoneBr.nullable(),
  email: Email.nullable(),
  origem: LeadOrigin,
  utm: Utm,
  consentimentoMarketing: z.boolean(),
  consentimentoTextoVersao: text(40).nullable(),
  status: LeadStatus,
  atribuidoA: Id.nullable(),
  criadoEm: Timestamp,
});
export type Lead = z.infer<typeof Lead>;

export const LeadEvent = z.object({
  leadId: Id,
  tipo: LeadEventType,
  /** `null` = ação do sistema. */
  autorId: Id.nullable(),
  nota: text(LEAD_NOTE_MAX).nullable(),
  criadoEm: Timestamp,
});
export type LeadEvent = z.infer<typeof LeadEvent>;

/** Dia e período pedidos pelo visitante (RF-51). */
export const VisitPreference = z.strictObject({ dia: DateOnly, periodo: VisitPeriod });
export type VisitPreference = z.infer<typeof VisitPreference>;

/** O token de confirmação é segredo do servidor e não faz parte da entidade. */
export const Visit = z.object({
  id: Id,
  leadId: Id,
  listingId: Id,
  data: DateOnly,
  periodo: VisitPeriod,
  /** Hora combinada pelo corretor, no fuso de São Paulo (RF-55). */
  horario: TimeOfDay.nullable(),
  status: VisitStatus,
});
export type Visit = z.infer<typeof Visit>;
