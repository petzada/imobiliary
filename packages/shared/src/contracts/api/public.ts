// Corpos e respostas dos HTTP públicos (PRD §10.5.1). Tudo estrito: campo extra é rejeitado.
import { z } from 'zod';

import { ContactConsents, LeadContact, Utm, VisitPreference, VisitStatus } from '../lead';
import { ListingCard } from '../listing';
import { Nearby, NEARBY_MAX_BY_LEVEL } from '../nearby';
import { Email, GeoPoint, HttpUrl, Id, PhoneBr, text } from '../primitives';

export const TurnstileToken = z.string().min(1).max(2048);
/** Token opaco ou assinado que viaja em URL. */
export const UrlToken = z.string().regex(/^[A-Za-z0-9_.~-]{8,512}$/, 'Link inválido');

/**
 * Carteira da vitrine. `properties` é o `ListingCard`, o recorte de `ListingPublic` usado em pins e
 * lista (§9.5: poucos KB); a ficha completa vem de `GET /listings/{id}`. A geometria é sempre o
 * ponto publicado (`localizacao.ponto`), nunca o real.
 */
export const ListingFeature = z
  .strictObject({
    type: z.literal('Feature'),
    id: Id,
    geometry: z.strictObject({
      type: z.literal('Point'),
      coordinates: z.tuple([z.number(), z.number()]),
    }),
    properties: ListingCard,
  })
  .refine(
    ({ id, geometry, properties }) =>
      id === properties.id &&
      geometry.coordinates[0] === properties.localizacao.ponto.lon &&
      geometry.coordinates[1] === properties.localizacao.ponto.lat,
    'A geometria deve ser o ponto publicado do próprio imóvel',
  );
export type ListingFeature = z.infer<typeof ListingFeature>;

export const ListingFeatureCollection = z.strictObject({
  type: z.literal('FeatureCollection'),
  features: z.array(ListingFeature),
});
export type ListingFeatureCollection = z.infer<typeof ListingFeatureCollection>;

export const toListingFeature = (card: ListingCard): ListingFeature => ({
  type: 'Feature',
  id: card.id,
  geometry: {
    type: 'Point',
    coordinates: [card.localizacao.ponto.lon, card.localizacao.ponto.lat],
  },
  properties: card,
});

/** Já arredondado pelo nível no servidor; valide com `nearbyListFor(nivel)` antes de enviar. */
export const NearbyResponse = z.array(Nearby).max(NEARBY_MAX_BY_LEVEL.exata);
export type NearbyResponse = z.infer<typeof NearbyResponse>;

export const WhatsappLeadRequest = z.strictObject({
  listingId: Id,
  utm: Utm.default({}),
  turnstileToken: TurnstileToken,
});
export const WhatsappLeadResponse = z.strictObject({
  /** `https://wa.me/55DDDNUMERO?text=...` com título e link do imóvel (RF-50). */
  redirectUrl: z.string().regex(/^https:\/\/wa\.me\/55\d{10,11}(\?text=\S*)?$/),
});

const contact = {
  ...LeadContact.shape,
  consentimentos: ContactConsents,
  /** UTMs preservadas até o lead (E08-04). */
  utm: Utm.default({}),
  turnstileToken: TurnstileToken,
};

export const VisitRequest = z.strictObject({
  listingId: Id,
  ...contact,
  ...VisitPreference.shape,
});
export const VisitResponse = z.strictObject({ visitId: Id });

export const UnlockRequest = z.strictObject(contact);
/** Única resposta pública com a coordenada exata: só depois do `location_unlock` (RF-53). */
export const UnlockResponse = z.strictObject({ ...GeoPoint.shape, token: UrlToken });

export const ReportReason = z.enum(['indisponivel', 'informacao_errada', 'suspeita_golpe']);
export type ReportReason = z.infer<typeof ReportReason>;
export const ReportRequest = z.strictObject({
  listingId: Id,
  motivo: ReportReason,
  detalhe: text(1000, 0).optional(),
  turnstileToken: TurnstileToken,
});

export const OkResponse = z.strictObject({ ok: z.literal(true) });

/** E-mail ou telefone com DDD do titular. */
export const PrivacyContact = z.union([Email, PhoneBr], 'Informe um e-mail ou telefone');
export const PrivacyRequestType = z.enum(['acesso', 'correcao', 'exclusao', 'portabilidade']);
export type PrivacyRequestType = z.infer<typeof PrivacyRequestType>;
export const VerificationCode = z.string().regex(/^\d{6}$/, 'O código tem 6 números');

export const PrivacySubjectRequest = z.strictObject({
  contato: PrivacyContact,
  tipo: PrivacyRequestType,
  turnstileToken: TurnstileToken.optional(),
});
export const PrivacyVerifyRequest = z.strictObject({
  contato: PrivacyContact,
  codigo: VerificationCode,
});
export const PrivacyVerifyResponse = z.strictObject({ requestId: Id });

export const VisitConfirmResponse = z.strictObject({ status: VisitStatus });

export const UsageEventType = z.enum(['vitrine_view', 'listing_open', 'contact_click', 'share']);
export type UsageEventType = z.infer<typeof UsageEventType>;
/** Sem identificador do visitante (D28, RNF-72). */
export const UsageEvent = z
  .strictObject({
    tipo: UsageEventType,
    listingId: Id.optional(),
    host: z.string().min(1).max(253),
  })
  .refine((event) => event.tipo !== 'listing_open' || event.listingId !== undefined, {
    path: ['listingId'],
    error: 'Informe o imóvel',
  });
export type UsageEvent = z.infer<typeof UsageEvent>;

export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;

const fileName = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/);

export const TileParams = z.strictObject({
  arquivo: fileName,
  z: z.coerce.number().int().min(0).max(22),
  x: z.coerce.number().int().min(0),
  /** Aceita extensão (`1234.mvt`). */
  y: z.string().regex(/^\d{1,7}(\.[a-z]{2,5})?$/),
});

/** `coverage.json`: municípios publicados e o nome versionado de cada arquivo (§9.2). */
export const CoverageManifest = z.strictObject({
  geradoEm: z.iso.datetime({ offset: true }),
  atribuicoes: z.array(text(200)).min(1),
  /** Base 2D do Brasil (D32); `null` enquanto não publicada. */
  base: fileName.nullable(),
  municipios: z.array(
    z.strictObject({
      codigoIbge: z.string().regex(/^\d{7}$/),
      nome: text(80),
      uf: z.string().length(2),
      versao: text(40),
      /** Oeste, sul, leste, norte. */
      bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
      arquivos: z.strictObject({
        base: fileName,
        predios: fileName,
        dem: fileName,
        arvores: fileName.nullable(),
      }),
    }),
  ),
});
export type CoverageManifest = z.infer<typeof CoverageManifest>;

/** Link de ação usado em respostas do painel. */
export const WhatsappLink = HttpUrl.refine((url) => url.startsWith('https://wa.me/'));
