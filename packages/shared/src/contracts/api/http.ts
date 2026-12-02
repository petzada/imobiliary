// Tabela dos HTTP públicos (PRD §10.5.1). A rota completa é `httpPath(nome)`.
import { z } from 'zod';

import { Filters } from '../filters';
import { ListingPublic } from '../listing';
import { Id } from '../primitives';
import * as p from './public';
import { API_PREFIX, type Epic } from './version';

/** `api` = sob `/api/v1`; `host` = raiz do site; `tiles` = `tiles.imobiliary.com.br`. */
export type HttpBase = 'api' | 'host' | 'tiles';

export interface HttpEndpoint {
  method: 'GET' | 'POST';
  base: HttpBase;
  path: string;
  epico: Epic;
  params?: z.ZodType;
  /** Na vitrine, leia a URL com `parseFilters`, que descarta o que for inválido. */
  query?: z.ZodType;
  body?: z.ZodType;
  status: 200 | 201 | 204;
  contentType: string | null;
  /** JSON validado; texto é `string`; binário é `Uint8Array`; 204 é `undefined`. */
  response: z.ZodType;
}

const JSON_TYPE = 'application/json; charset=utf-8';
const text = z.string().min(1);
const binary = z.instanceof(Uint8Array);
const byId = z.strictObject({ id: Id });
const byListing = z.strictObject({ listingId: Id });
const byToken = z.strictObject({ token: p.UrlToken });

type Defaults = { base: 'api'; status: 200; contentType: string };
const define = <
  const E extends Omit<HttpEndpoint, keyof Defaults> & Partial<Pick<HttpEndpoint, keyof Defaults>>,
>(
  endpoint: E,
) =>
  ({ base: 'api', status: 200, contentType: JSON_TYPE, ...endpoint }) as unknown as Omit<
    Defaults,
    keyof E
  > &
    E;

export const HTTP_ENDPOINTS = {
  vitrineListings: define({
    method: 'GET',
    path: '/vitrine/listings.geojson',
    epico: 'E07',
    contentType: 'application/geo+json; charset=utf-8',
    query: Filters,
    response: p.ListingFeatureCollection,
  }),
  listing: define({
    method: 'GET',
    path: '/listings/{id}',
    epico: 'E07',
    params: byId,
    response: ListingPublic,
  }),
  listingNearby: define({
    method: 'GET',
    path: '/listings/{id}/nearby',
    epico: 'E07',
    params: byId,
    response: p.NearbyResponse,
  }),
  leadWhatsapp: define({
    method: 'POST',
    path: '/leads/whatsapp',
    epico: 'E11',
    body: p.WhatsappLeadRequest,
    response: p.WhatsappLeadResponse,
  }),
  visitRequest: define({
    method: 'POST',
    path: '/visits',
    epico: 'E11',
    status: 201,
    body: p.VisitRequest,
    response: p.VisitResponse,
  }),
  unlock: define({
    method: 'POST',
    path: '/unlock/{listingId}',
    epico: 'E11',
    params: byListing,
    body: p.UnlockRequest,
    response: p.UnlockResponse,
  }),
  report: define({
    method: 'POST',
    path: '/reports',
    epico: 'E11',
    body: p.ReportRequest,
    response: p.OkResponse,
  }),
  privacyRequest: define({
    method: 'POST',
    path: '/privacy/requests',
    epico: 'E18',
    body: p.PrivacySubjectRequest,
    response: p.OkResponse,
  }),
  privacyVerify: define({
    method: 'POST',
    path: '/privacy/verify',
    epico: 'E18',
    body: p.PrivacyVerifyRequest,
    response: p.PrivacyVerifyResponse,
  }),
  visitConfirm: define({
    method: 'POST',
    path: '/visits/{token}/confirm',
    epico: 'E11',
    params: byToken,
    response: p.VisitConfirmResponse,
  }),
  listingAvailable: define({
    method: 'GET',
    path: '/listings/available/{tokenAssinado}',
    epico: 'E10',
    params: z.strictObject({ tokenAssinado: p.UrlToken }),
    contentType: 'text/html; charset=utf-8',
    response: text,
  }),
  event: define({
    method: 'POST',
    path: '/events',
    epico: 'E07',
    status: 204,
    contentType: null,
    body: p.UsageEvent,
    response: z.undefined(),
  }),
  vrsyncFeed: define({
    method: 'GET',
    path: '/feeds/vrsync/{token}.xml',
    epico: 'E13',
    params: byToken,
    contentType: 'application/xml; charset=utf-8',
    response: text,
  }),
  ogImage: define({
    method: 'GET',
    path: '/og/{listingId}.png',
    epico: 'E08',
    params: byListing,
    contentType: 'image/png',
    response: binary,
  }),
  sitemap: define({
    method: 'GET',
    base: 'host',
    path: '/sitemap.xml',
    epico: 'E08',
    contentType: 'application/xml; charset=utf-8',
    response: text,
  }),
  robots: define({
    method: 'GET',
    base: 'host',
    path: '/robots.txt',
    epico: 'E08',
    contentType: 'text/plain; charset=utf-8',
    response: text,
  }),
  tile: define({
    method: 'GET',
    base: 'tiles',
    path: '/{arquivo}/{z}/{x}/{y}',
    epico: 'E01',
    params: p.TileParams,
    contentType: 'application/octet-stream',
    response: binary,
  }),
  coverageManifest: define({
    method: 'GET',
    base: 'tiles',
    path: '/coverage.json',
    epico: 'E04',
    response: p.CoverageManifest,
  }),
} satisfies Record<string, HttpEndpoint>;

export type HttpName = keyof typeof HTTP_ENDPOINTS;
type Part<N extends HttpName, K extends 'params' | 'query' | 'body'> =
  (typeof HTTP_ENDPOINTS)[N] extends Record<K, infer S extends z.ZodType> ? S : z.ZodUndefined;

/** O que o cliente envia. */
export type HttpRequest<N extends HttpName> = {
  params: z.input<Part<N, 'params'>>;
  query: z.input<Part<N, 'query'>>;
  body: z.input<Part<N, 'body'>>;
};
/** O que o servidor recebe depois de validar. */
export type HttpParsed<N extends HttpName> = {
  params: z.output<Part<N, 'params'>>;
  query: z.output<Part<N, 'query'>>;
  body: z.output<Part<N, 'body'>>;
};
export type HttpResponse<N extends HttpName> = z.output<(typeof HTTP_ENDPOINTS)[N]['response']>;

export function httpPath(name: HttpName): string {
  const { base, path } = HTTP_ENDPOINTS[name];
  return base === 'api' ? `${API_PREFIX}${path}` : path;
}
