// Stubs dos HTTP públicos e webhooks, sem framework: entram partes simples, sai status e corpo.
// Não persistem nada nem verificam Turnstile, tokens ou assinaturas.
import {
  ApiException,
  type ApiError,
  ERRORS,
  type Filters,
  type FiltersInput,
  HTTP_ENDPOINTS,
  type HttpEndpoint,
  type HttpName,
  type HttpParsed,
  httpPath,
  type HttpResponse,
  type ListingPublic,
  mainArea,
  OG_IMAGE_SIZE,
  parseFilters,
  parseInput,
  toListingCard,
  toListingFeature,
  type WebhookName,
  WEBHOOKS,
} from '../contracts';
import { demoExactPoint } from './demo/private';
import { DEMO_HOST, DEMO_NOW, DEMO_PHONE, demoListings, demoNearby } from './demo/public';
import { solidPng } from './png';

function find(id: string): ListingPublic {
  const listing = demoListings.find((item) => item.id === id);
  if (!listing) throw new ApiException('nao_encontrado');
  return listing;
}

/** Vendido e alugado não recebem contato (D21). */
function contactable(id: string): ListingPublic {
  const listing = find(id);
  if (listing.preco === null) throw new ApiException('imovel_indisponivel');
  return listing;
}

function filterListings(filters: Filters): ListingPublic[] {
  const within = (value: number | null, min?: number, max?: number) =>
    (min === undefined && max === undefined) ||
    (value !== null && value >= (min ?? 0) && value <= (max ?? Infinity));
  const result = demoListings.filter(
    (item) =>
      (!filters.finalidade || item.finalidade === filters.finalidade) &&
      (!filters.tipos?.length || filters.tipos.includes(item.tipo)) &&
      (!filters.cidade || item.localizacao.cidade === filters.cidade) &&
      (!filters.bairros?.length || filters.bairros.includes(item.localizacao.bairro)) &&
      within(item.preco, filters.precoMin, filters.precoMax) &&
      within(item.quartos, filters.quartosMin) &&
      within(item.vagas, filters.vagasMin) &&
      within(mainArea(item), filters.areaMin),
  );
  const [field, direction] = filters.ordem?.split('_') ?? [];
  if (!field) return result;
  const key = (item: ListingPublic) => (field === 'preco' ? item.preco : mainArea(item)) ?? 0;
  return result.sort((a, b) => (key(a) - key(b)) * (direction === 'desc' ? -1 : 1));
}

const url = (path: string) => `https://${DEMO_HOST}${path}`;
const listingUrl = (item: ListingPublic) => url(`/${item.slug}-${item.codigo}`);

export const httpStubs: { [N in HttpName]: (request: HttpParsed<N>) => HttpResponse<N> } = {
  vitrineListings: ({ query }) => ({
    type: 'FeatureCollection',
    features: filterListings(query).map((item) => toListingFeature(toListingCard(item))),
  }),
  listing: ({ params }) => find(params.id),
  listingNearby: ({ params }) => [...(demoNearby[find(params.id).id] ?? [])],
  leadWhatsapp: ({ body }) => {
    const listing = contactable(body.listingId);
    const message = `Olá! Tenho interesse em: ${listing.titulo} ${listingUrl(listing)}`;
    return { redirectUrl: `https://wa.me/55${DEMO_PHONE}?text=${encodeURIComponent(message)}` };
  },
  visitRequest: ({ body }) => ({ visitId: `visita-${contactable(body.listingId).id}` }),
  unlock: ({ params }) => {
    const { id } = contactable(params.listingId);
    const point = demoExactPoint(id);
    if (!point) throw new ApiException('nao_encontrado');
    return { ...point, token: `demo-desbloqueio-${id}` };
  },
  report: ({ body }) => {
    find(body.listingId);
    return { ok: true };
  },
  privacyRequest: () => ({ ok: true }),
  /** Código de demonstração: `000000`. */
  privacyVerify: ({ body }) => {
    if (body.codigo !== '000000') throw new ApiException('codigo_invalido');
    return { requestId: 'pedido-demo' };
  },
  visitConfirm: () => ({ status: 'confirmada' }),
  listingAvailable: () =>
    '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Disponibilidade confirmada</title><h1>Disponibilidade confirmada</h1></html>',
  event: ({ body }) => {
    if (body.listingId) find(body.listingId);
    return undefined;
  },
  vrsyncFeed: () => {
    const items = demoListings
      .filter((item) => item.preco !== null)
      .map(
        (item) =>
          `<Listing><ListingID>${item.codigo}</ListingID><Title>${item.titulo}</Title></Listing>`,
      );
    return `<?xml version="1.0" encoding="UTF-8"?><ListingDataFeed><Listings>${items.join('')}</Listings></ListingDataFeed>`;
  },
  ogImage: ({ params }) => {
    find(params.listingId);
    return solidPng(OG_IMAGE_SIZE.width, OG_IMAGE_SIZE.height, [0, 150, 247]);
  },
  sitemap: () => {
    const urls = demoListings.map((item) => `<url><loc>${listingUrl(item)}</loc></url>`);
    return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`;
  },
  robots: () => `User-agent: *\nAllow: /\nSitemap: ${url('/sitemap.xml')}\n`,
  /** Tile vazio: o mapa real vem de `apps/tiles`. */
  tile: () => new Uint8Array(),
  coverageManifest: () => ({
    geradoEm: DEMO_NOW,
    atribuicoes: ['© OpenStreetMap contributors', 'Overture Maps', 'Copernicus/ANADEM'],
    base: null,
    municipios: [
      {
        codigoIbge: '3547809',
        nome: 'Santo André',
        uf: 'SP',
        versao: 'demo',
        bbox: [-46.548, -23.672, -46.518, -23.646],
        arquivos: {
          base: '3547809-base.demo.pmtiles',
          predios: '3547809-predios.demo.pmtiles',
          dem: '3547809-dem.demo.pmtiles',
          arvores: null,
        },
      },
    ],
  }),
};

export interface StubParts {
  params?: unknown;
  query?: FiltersInput;
  body?: unknown;
}
export interface StubResponse {
  status: number;
  contentType: string | null;
  /** Objeto (serializar em JSON), texto, bytes ou `undefined`. */
  body: unknown;
}

function failure(error: unknown): StubResponse {
  if (!(error instanceof ApiException)) throw error;
  const body: ApiError = error.body;
  return {
    status: ERRORS[body.code].status,
    contentType: 'application/json; charset=utf-8',
    body,
  };
}

/** Valida a entrada, executa o stub e confere a saída contra o contrato (RNF-20). */
export function callHttpStub(name: HttpName, parts: StubParts = {}): StubResponse {
  const endpoint: HttpEndpoint = HTTP_ENDPOINTS[name];
  try {
    const request = {
      params: endpoint.params && parseInput(endpoint.params, parts.params ?? {}),
      query: endpoint.query && parseFilters(parts.query ?? ''),
      body: endpoint.body && parseInput(endpoint.body, parts.body),
    };
    const handler = httpStubs[name] as (input: typeof request) => unknown;
    return {
      status: endpoint.status,
      contentType: endpoint.contentType,
      body: endpoint.response.parse(handler(request)),
    };
  } catch (error) {
    return failure(error);
  }
}

const routes = (Object.keys(HTTP_ENDPOINTS) as HttpName[]).map((name) => {
  const keys: string[] = [];
  const pattern = httpPath(name)
    .replaceAll('.', '\\.')
    .replace(/\{(\w+)\}/g, (_, key: string) => {
      keys.push(key);
      return '([^/]+)';
    });
  return { name, keys, regex: new RegExp(`^${pattern}$`) };
});

/** Acha o contrato de uma requisição. `tiles` escolhe o host de tiles. */
export function matchHttpRoute(
  method: string,
  pathname: string,
  { tiles = false } = {},
): { name: HttpName; params: Record<string, string> } | null {
  for (const { name, keys, regex } of routes) {
    const endpoint = HTTP_ENDPOINTS[name];
    if (endpoint.method !== method || (endpoint.base === 'tiles') !== tiles) continue;
    const match = regex.exec(pathname);
    if (!match) continue;
    return { name, params: Object.fromEntries(keys.map((key, i) => [key, match[i + 1] ?? ''])) };
  }
  return null;
}

/** `headers` com nomes em minúsculas. Só confere o formato do segredo, não o valor. */
export function callWebhookStub(
  name: WebhookName,
  request: { headers: Record<string, string | undefined>; body: unknown },
): StubResponse {
  const webhook = WEBHOOKS[name];
  try {
    if (!webhook.headers.safeParse(request.headers).success) {
      throw new ApiException('assinatura_invalida');
    }
    parseInput(webhook.body, request.body);
    return { status: 200, contentType: 'application/json; charset=utf-8', body: { ok: true } };
  } catch (error) {
    return failure(error);
  }
}
