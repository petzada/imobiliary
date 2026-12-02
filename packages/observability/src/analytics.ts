// Análise de uso (D28, RNF-72). Envio próprio pela API de captura do PostHog, sempre a partir
// do servidor: o navegador do visitante não fala com o PostHog, não ganha cookie e não tem o IP
// repassado. A E07-10 (eventos da vitrine) e a E20-03 (Web Vitals) usam esta mesma interface.
import { type ObservabilityEnv, post, type TransportOptions, transportOptions } from './env';
import { log } from './log';
import { redact } from './redact';

export interface AnalyticsEvent {
  event: string;
  /** Anônimo: id aleatório da visita, sem relação com a pessoa. Painel: id do usuário. */
  distinctId: string;
  /** Só `true` no painel logado: cria perfil de pessoa no PostHog (D28). */
  identified?: boolean;
  /** `org_id` sempre que houver organização. */
  properties?: Readonly<Record<string, unknown>>;
}

export interface Analytics {
  /** Nunca lança. */
  capture(event: AnalyticsEvent): Promise<void>;
}

const DEFAULT_HOST = 'https://us.i.posthog.com';

export function createAnalytics(env: ObservabilityEnv, options: TransportOptions = {}): Analytics {
  return {
    async capture({ event, distinctId, identified = false, properties = {} }) {
      const payload = {
        event,
        distinct_id: distinctId,
        properties: {
          ...(redact(properties) as Record<string, unknown>),
          $process_person_profile: identified,
          // O IP que o PostHog vê é o do servidor: não vale como localização.
          $geoip_disable: true,
        },
        timestamp: new Date().toISOString(),
      };
      // As propriedades já estão redigidas e o `distinct_id` é um identificador.
      if (!env.POSTHOG_KEY) return console.log({ outcome: 'analytics-local', ...payload });
      const base = (env.POSTHOG_HOST || DEFAULT_HOST).replace(/\/+$/, '');
      const status = await post(
        `${base}/i/v0/e/`,
        { 'content-type': 'application/json' },
        JSON.stringify({ api_key: env.POSTHOG_KEY, ...payload }),
        transportOptions(env, options),
      );
      if (status !== 200) log.error({ outcome: 'posthog-falhou', status });
    },
  };
}
