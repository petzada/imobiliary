// Datas no fuso de São Paulo (RNF-71). Um dia civil (`2026-12-02`) nunca muda de dia.
export const SAO_PAULO_TZ = 'America/Sao_Paulo';

/** `Date`, milissegundos, instante ISO com fuso ou dia civil `AAAA-MM-DD`. */
export type DateInput = Date | number | string;

const isDateOnly = (input: DateInput): boolean =>
  typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input);

// Dia civil é lido como meia-noite UTC e formatado em UTC.
const zoneOf = (input: DateInput) => (isDateOnly(input) ? 'UTC' : SAO_PAULO_TZ);

function parts(input: DateInput) {
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: zoneOf(input),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(input));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    formatted.find((part) => part.type === type)?.value ?? '';
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
  };
}

/** `02/12/2026` */
export function formatDate(input: DateInput): string {
  const { day, month, year } = parts(input);
  return `${day}/${month}/${year}`;
}

/** `02/12/2026 14:30` */
export function formatDateTime(input: DateInput): string {
  const { hour, minute } = parts(input);
  return `${formatDate(input)} ${hour}:${minute}`;
}

/** `quarta-feira, 2 de dezembro` */
export const formatDateLong = (input: DateInput): string =>
  new Intl.DateTimeFormat('pt-BR', {
    timeZone: zoneOf(input),
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(input));

/** O dia civil em São Paulo, para valores de `<input type="date">` e agregados diários. */
export function dayInSaoPaulo(input: Date | number | string = new Date()): string {
  const { day, month, year } = parts(input);
  return `${year}-${month}-${day}`;
}
