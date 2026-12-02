// Caminho para o log: tudo passa pela redação antes de chegar ao console (nos Workers, ao
// Workers Logs). Prefira objetos: os campos ficam pesquisáveis.
import { redact } from './redact';

type Entry = string | Readonly<Record<string, unknown>>;

export const log = {
  info: (entry: Entry): void => console.log(redact(entry)),
  warn: (entry: Entry): void => console.warn(redact(entry)),
  error: (entry: Entry): void => console.error(redact(entry)),
};
