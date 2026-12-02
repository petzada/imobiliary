// Rastreador de erros (RNF-50). Envio próprio no formato de envelope do Sentry: sem SDK, sem
// breadcrumbs nem dados da requisição, então só sai o que é montado aqui.
import { type ObservabilityEnv, post, type TransportOptions, transportOptions } from './env';
import { log } from './log';
import { redactText } from './redact';

/** Contexto do erro. `org_id` sempre que houver organização. */
export type Tags = Readonly<Record<string, string | number | null | undefined>>;

export interface ErrorTracker {
  /** Nunca lança: falha de telemetria não derruba quem chamou. */
  captureException(error: unknown, tags?: Tags): Promise<void>;
}

interface Frame {
  function: string;
  filename: string;
  lineno: number;
  colno: number;
}

const V8_FRAME = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/;
const GECKO_FRAME = /^\s*(.*?)@(.+?):(\d+):(\d+)\s*$/;

/** Quadros da pilha, sem a linha da mensagem e sem a query das URLs. */
function parseFrames(stack: string, message: string): Frame[] {
  const at = message ? stack.indexOf(message) : -1;
  const lines = (at < 0 ? stack : stack.slice(at + message.length)).split('\n');
  return lines.slice(0, 40).flatMap((line) => {
    // A pilha pode vir do navegador: linha enorme não passa pelas expressões.
    if (line.length > 500) return [];
    const match = V8_FRAME.exec(line) ?? GECKO_FRAME.exec(line);
    if (!match) return [];
    const [, name, file = '', row, column] = match;
    return {
      function: redactText(name || '?'),
      filename: redactText(file.replace(/[?#].*$/, '')),
      lineno: Number(row),
      colno: Number(column),
    };
  });
}

function describe(error: unknown, tags: Tags) {
  const failure = error instanceof Error ? error : undefined;
  const message = failure ? failure.message : typeof error === 'string' ? error : '';
  return {
    type: redactText(failure?.name ?? typeof error).slice(0, 100),
    message: redactText(message).slice(0, 500),
    frames: parseFrames(failure?.stack ?? '', message),
    tags: Object.fromEntries(
      Object.entries(tags).flatMap(([key, value]) =>
        value == null || value === '' ? [] : [[key, redactText(String(value)).slice(0, 200)]],
      ),
    ),
  };
}

function parseDsn(dsn: string) {
  const url = URL.parse(dsn);
  const project = url?.pathname.split('/').pop();
  if (!url?.username || !project) return undefined;
  const prefix = url.pathname.slice(0, -project.length - 1);
  return { key: url.username, url: `${url.origin}${prefix}/api/${project}/envelope/` };
}

function envelope(dsn: string, env: ObservabilityEnv, error: ReturnType<typeof describe>) {
  const eventId = crypto.randomUUID().replaceAll('-', '');
  const now = new Date();
  const event = JSON.stringify({
    event_id: eventId,
    timestamp: now.getTime() / 1000,
    platform: 'javascript',
    level: 'error',
    environment: env.SENTRY_ENVIRONMENT,
    release: env.SENTRY_RELEASE,
    tags: error.tags,
    exception: {
      values: [
        {
          type: error.type,
          value: error.message,
          // O Sentry espera o quadro mais antigo primeiro.
          stacktrace: { frames: error.frames.toReversed() },
        },
      ],
    },
  });
  const header = JSON.stringify({ event_id: eventId, sent_at: now.toISOString(), dsn });
  const item = JSON.stringify({ type: 'event', length: new TextEncoder().encode(event).length });
  return `${header}\n${item}\n${event}\n`;
}

/**
 * Sempre registra no log o tipo, as tags e a pilha (nunca o texto do erro). Com `SENTRY_DSN`,
 * envia também ao Sentry, com a mensagem já sem dados pessoais.
 */
export function createErrorTracker(
  env: ObservabilityEnv,
  options: TransportOptions = {},
): ErrorTracker {
  return {
    async captureException(error, tags = {}) {
      const found = describe(error, tags);
      log.error({
        outcome: 'erro-capturado',
        tipo: found.type,
        tags: found.tags,
        pilha: found.frames.slice(0, 8).map((f) => `${f.function} ${f.filename}:${f.lineno}`),
      });
      const dsn = env.SENTRY_DSN;
      if (!dsn) return;
      const target = parseDsn(dsn);
      if (!target) return log.error({ outcome: 'sentry-dsn-invalido' });
      const headers = {
        'content-type': 'application/x-sentry-envelope',
        'x-sentry-auth': `Sentry sentry_version=7, sentry_key=${target.key}`,
      };
      const body = envelope(dsn, env, found);
      const status = await post(target.url, headers, body, transportOptions(env, options));
      if (status !== 200) log.error({ outcome: 'sentry-falhou', status });
    },
  };
}
