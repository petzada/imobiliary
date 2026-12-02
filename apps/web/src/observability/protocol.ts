// O que o navegador manda para o próprio site. Só tipos e o caminho: entra no cliente.
export const TELEMETRY_PATH = '/api/telemetria';

export type TelemetryEvent =
  { tipo: 'pagina' } | { tipo: 'erro'; nome: string; mensagem: string; pilha?: string };

export type Telemetry = TelemetryEvent & {
  /** Id da rota (`/(vitrine)/imovel/$id`): modelo, nunca a URL com ids, busca ou token. */
  rota: string;
  /** Aleatório, só na memória da aba. Não identifica a pessoa. */
  visita: string;
};
