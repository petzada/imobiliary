// `leads.*` e `visits.*` (E11). Respostas têm dados pessoais: não registrar em log (RF-54, RF-55).
import { z } from 'zod';

import { WhatsappLink } from '../api/public';
import {
  Lead,
  LEAD_NOTE_MAX,
  LeadEvent,
  LeadOrigin,
  LeadStatus,
  Visit,
  VisitStatus,
} from '../lead';
import { DateOnly, HttpUrl, Id, PersonName, PhoneBr, text, TimeOfDay } from '../primitives';
import { CsvFile, fnFactory, ListingRef, pageInput, paginated } from './common';

const fn = fnFactory('E11');

export const LeadSummary = Lead.extend({
  imovel: ListingRef,
  responsavelNome: PersonName.nullable(),
});
export type LeadSummary = z.infer<typeof LeadSummary>;

export const VisitSummary = Visit.extend({
  imovel: ListingRef,
  lead: z.strictObject({ id: Id, nome: PersonName.nullable(), telefone: PhoneBr.nullable() }),
});
export type VisitSummary = z.infer<typeof VisitSummary>;

const leadFilters = {
  status: LeadStatus.optional(),
  origem: LeadOrigin.optional(),
  listingId: Id.optional(),
  atribuidoA: Id.optional(),
};
const visitFilters = {
  de: DateOnly.optional(),
  ate: DateOnly.optional(),
  status: VisitStatus.optional(),
  listingId: Id.optional(),
};

const lead = { leadId: Id };
const visit = { visitId: Id };
const note = { nota: text(LEAD_NOTE_MAX) };

export const LeadDetail = z.strictObject({
  lead: LeadSummary,
  eventos: z.array(LeadEvent),
  visitas: z.array(VisitSummary),
});
export const VisitDetail = z.strictObject({ visita: VisitSummary, eventos: z.array(LeadEvent) });

export const leadsFns = {
  list: fn('membro', z.strictObject({ ...leadFilters, ...pageInput }), paginated(LeadSummary)),
  get: fn('membro', z.strictObject(lead), LeadDetail),
  setStatus: fn('membro', z.strictObject({ ...lead, status: LeadStatus }), LeadSummary),
  addNote: fn('membro', z.strictObject({ ...lead, ...note }), LeadEvent),
  exportCsv: fn('membro', z.strictObject(leadFilters), CsvFile),
};

export const visitsFns = {
  list: fn('membro', z.strictObject({ ...visitFilters, ...pageInput }), paginated(VisitSummary)),
  get: fn('membro', z.strictObject(visit), VisitDetail),
  setStatus: fn(
    'membro',
    z.strictObject({
      ...visit,
      status: VisitStatus.extract(['confirmada', 'cancelada', 'realizada']),
    }),
    VisitSummary,
  ),
  addNote: fn('membro', z.strictObject({ ...visit, ...note }), LeadEvent),
  exportCsv: fn('membro', z.strictObject(visitFilters), CsvFile),
  /** O corretor marca dia e hora; o visitante recebe o link de confirmação (RF-55). */
  confirm: fn(
    'membro',
    z.strictObject({ ...visit, data: DateOnly, horario: TimeOfDay }),
    z.strictObject({
      visita: VisitSummary,
      linkConfirmacao: HttpUrl,
      /** Mensagem pronta no WhatsApp do próprio corretor; `null` sem telefone. */
      whatsappUrl: WhatsappLink.nullable(),
    }),
  ),
};
