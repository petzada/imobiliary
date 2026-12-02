// Cada item do PRD §10.5 e do ADR 0003, transcrito, contra o que o pacote exporta. Falta ou sobra
// quebra.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  API_PREFIX,
  ERRORS,
  HTTP_ENDPOINTS,
  httpPath,
  type HttpName,
  type MapImmersionApi,
  type MapViewHandle,
  type MapViewProps,
  MapMode,
  NOTICE_PRODUCERS,
  type PickResult,
  QUEUE_PAYLOADS,
  QUEUE_ROUTES,
  QueueMessage,
  SERVER_FUNCTIONS,
  WEBHOOKS,
} from '../index';
import { httpStubs, serverFnStubs } from '../stubs';

const sorted = (list: Iterable<string>) => [...list].sort();

/** §10.5.1: método, rota completa e épico. */
const HTTP = `
GET /api/v1/vitrine/listings.geojson E07
GET /api/v1/listings/{id} E07
GET /api/v1/listings/{id}/nearby E07
POST /api/v1/leads/whatsapp E11
POST /api/v1/visits E11
POST /api/v1/unlock/{listingId} E11
POST /api/v1/reports E11
POST /api/v1/privacy/requests E18
POST /api/v1/privacy/verify E18
POST /api/v1/visits/{token}/confirm E11
GET /api/v1/listings/available/{tokenAssinado} E10
POST /api/v1/events E07
GET /api/v1/feeds/vrsync/{token}.xml E13
GET /api/v1/og/{listingId}.png E08
GET /sitemap.xml E08
GET /robots.txt E08
GET /{arquivo}/{z}/{x}/{y} E01
GET /coverage.json E04
`;

/** §10.5.2: épico, namespace e funções. A última linha vem do ADR 0003. */
const SERVER = `
E10 listings list get createDraft updateStep publish setStatus duplicate trash restore confirmAvailable
E10 photos createUploadUrl completeUpload reorder setCover remove
E14 ai generateText analyzePhotos usage
E11 leads list get setStatus addNote exportCsv
E11 visits list get setStatus addNote exportCsv confirm
E12 team invite accept remove setRoutingRule
E13 imports uploadFile setFeedUrl report
E13 exports requestFullExport report feedToken rotateFeedToken
E15 billing summary subscribe changeMethod switchAnnual cancel
E17 domains add status remove
E09 profile get update
E09 org get update checkSlug grantSupportAccess revokeSupportAccess
E10 geo cep nearestStreet buildingAt
E11 notifications subscribePush unsubscribePush preferences
E16 admin creciQueue creciDecide orgs enterSupport reports coverage reprocessCoverage whatsappStatus aiCosts setBeta
E18 privacy list resolve
`;

/** §10.5.5: evento, quem produz e quem consome. `export.run` vem do ADR 0003. */
const QUEUES = `
photo.process | E10 | E10
photo.ready | E10 | E10 E14
listing.changed | E10 E13 | E07-09 E04-09 E13-05
listing.published | E10 E13 | E07-09 E07-04 E04-09 E13-05
ai.text | E14 | E14
ai.photos | E14 | E14
notify.send | E09 E10 E04 E11 E12 E13 E15 E16 E17 E18 | E11-04
coverage.expand | E04 | E04-09
coverage.published | E04 | E04-09 E07-09
poi.updated | E04 | E07-04
import.run | E13 | E13
export.run | E13 | E13
retention.run | cron | E18-04
listing.lifecycle | cron | E10-06
`;

const rows = (table: string) => table.trim().split('\n');
const names = Object.keys(HTTP_ENDPOINTS) as HttpName[];

describe('§10.5.1 HTTP públicos', () => {
  it('exporta exatamente as rotas da tabela, com stub', () => {
    const exported = names.map(
      (name) => `${HTTP_ENDPOINTS[name].method} ${httpPath(name)} ${HTTP_ENDPOINTS[name].epico}`,
    );
    expect(sorted(exported)).toEqual(sorted(rows(HTTP)));
    expect(sorted(Object.keys(httpStubs))).toEqual(sorted(names));
  });

  it('versiona a API em v1', () => {
    expect(API_PREFIX).toBe('/api/v1');
  });
});

describe('§10.5.2 server functions', () => {
  const listed = rows(SERVER).flatMap((row) => {
    const [epic, namespace, ...fns] = row.split(' ');
    return fns.map((fn) => `${namespace}.${fn} ${epic}`);
  });

  it('exporta exatamente as funções da lista, com stub', () => {
    const exported = Object.entries(SERVER_FUNCTIONS).map(([name, fn]) => `${name} ${fn.epico}`);
    expect(sorted(exported)).toEqual(sorted(listed));
    expect(sorted(Object.keys(serverFnStubs))).toEqual(sorted(Object.keys(SERVER_FUNCTIONS)));
  });

  it('só o admin escolhe organização; o resto usa a da sessão', () => {
    for (const [name, fn] of Object.entries(SERVER_FUNCTIONS)) {
      const input = JSON.stringify(
        z.toJSONSchema(fn.input, { io: 'input', unrepresentable: 'any' }),
      );
      if (name.startsWith('admin.')) expect(fn.acesso, name).toBe('plataforma');
      else expect(input, name).not.toContain('"orgId"');
      expect(input, name).toContain('"additionalProperties":false');
    }
  });
});

describe('§10.5.3 webhooks', () => {
  it('exporta os três, com o épico dono', () => {
    expect(Object.values(WEBHOOKS).map((hook) => `${hook.path} ${hook.epico}`)).toEqual([
      '/api/webhooks/asaas E15',
      '/api/webhooks/whatsmiau E11',
      '/api/webhooks/pipeline E04',
    ]);
  });
});

describe('§10.5.4 API do mapa', () => {
  // `satisfies Record<keyof ...>` faz o `typecheck` falhar se o tipo ganhar ou perder membro.
  it('cobre propriedades, métodos, extensão de imersão e picker', () => {
    const props = {
      mode: 1,
      listings: 1,
      filters: 1,
      selectedId: 1,
      sunTime: 1,
      quality: 1,
      onReady: 1,
      onSelect: 1,
      onHover: 1,
      onCamera: 1,
      onUnsupported: 1,
      onPick: 1,
      pickValue: 1,
      resolveNearestStreet: 1,
    } satisfies Record<keyof MapViewProps, 1>;
    const methods = {
      flyToListing: 1,
      fitPortfolio: 1,
      orbit: 1,
      setSunTime: 1,
      setQuality: 1,
    } satisfies Record<keyof MapViewHandle, 1>;
    const immersion = {
      registerImmersion: 1,
      setFocusBuildings: 1,
      getSunDirection: 1,
      onQualityChange: 1,
    } satisfies Record<keyof MapImmersionApi, 1>;
    const pick = {
      lat: 1,
      lon: 1,
      buildingId: 1,
      buildingClass: 1,
      nearestStreet: 1,
    } satisfies Record<keyof PickResult, 1>;
    expect([props, methods, immersion, pick].map((item) => Object.keys(item).length)).toEqual([
      14, 5, 4, 5,
    ]);
    expect(MapMode.options).toEqual(['vitrine', 'picker', 'admin']);
  });
});

describe('§10.5.5 filas e eventos', () => {
  const events = rows(QUEUES).map((row) => row.split(' | ') as [string, string, string]);

  it('exporta cada evento com mensagem tipada, produtores e consumidores', () => {
    const listed = sorted(events.map(([name]) => name));
    expect(sorted(Object.keys(QUEUE_PAYLOADS))).toEqual(listed);
    expect(sorted(QueueMessage.options.map((option) => option.shape.tipo.value))).toEqual(listed);
    for (const [name, produces, consumes] of events) {
      const route = QUEUE_ROUTES[name as keyof typeof QUEUE_ROUTES];
      expect(sorted(route.produz), name).toEqual(sorted(produces.split(' ')));
      expect(sorted(route.consome), name).toEqual(sorted(consumes.split(' ')));
    }
  });

  it('todo produtor de notify.send tem ao menos um aviso, e ninguém mais', () => {
    expect(sorted(new Set(Object.values(NOTICE_PRODUCERS)))).toEqual(
      sorted(QUEUE_ROUTES['notify.send'].produz),
    );
  });
});

describe('erros padronizados', () => {
  it('todo código tem status e mensagem em pt-BR', () => {
    for (const [code, { status, message }] of Object.entries(ERRORS)) {
      expect(code).toMatch(/^[a-z_]+$/);
      expect(status).toBeGreaterThanOrEqual(400);
      expect(message.length).toBeGreaterThan(5);
    }
  });
});
