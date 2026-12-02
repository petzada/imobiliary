// Feed VRSync de exportação (RF-48, D15). Puro: quem lê o banco entrega os imóveis da organização.
// A saída é privada (URL com token): leva o endereço completo, que nunca vai a resposta pública.
import {
  type ListingPrivate,
  type ListingStatus,
  MIN_PHOTOS_FOR_PORTALS,
  TITLE_MAX,
  TITLE_MIN,
} from '../contracts/listing';
import { ufFromCodigoIbge } from '../contracts/primitives';
import { formatCep, formatPhone } from '../format/br';
import { DISPLAY_ADDRESS, FEATURE, PROPERTY_TYPE, STATE_NAME, tourMedia } from './values';
import { cdata, element, escapeXml, plainText, textElement } from './xml';

/** Limites do Grupo OLX para a descrição. */
export const VRSYNC_DESCRIPTION_MIN = 50;
export const VRSYNC_DESCRIPTION_MAX = 3000;
export const VRSYNC_REASON_MAX = 200;
/** O que vai ao portal. Vendido, alugado, pausado e rascunho saem na hora. */
export const FEED_STATUSES = ['publicado', 'reservado'] as const satisfies ListingStatus[];

type Fields =
  | ('id' | 'codigo' | 'slug' | 'status' | 'finalidade' | 'tipo' | 'titulo' | 'descricao')
  | ('preco' | 'condominio' | 'iptuAnual' | 'areaUtil' | 'areaTotal' | 'quartos' | 'suites')
  | ('banheiros' | 'vagas' | 'andar' | 'pavimentos' | 'ano' | 'aceitaPet' | 'mobiliado')
  | ('tourUrl' | 'cep' | 'rua' | 'numero' | 'complemento' | 'bairro' | 'cidade' | 'codigoIbge')
  | ('geom' | 'nivelLocalizacao');

export type VrsyncListing = Pick<ListingPrivate, Fields> & {
  caracteristicas: readonly string[];
  /** Só fotos prontas, na ordem de exibição; URLs JPEG sem EXIF. */
  fotos: readonly { url: string; capa: boolean }[];
};

export interface VrsyncPublisher {
  nome: string;
  /** CRECI da conta, por extenso: obrigatório em todo anúncio (PRD §16). */
  creci: string;
  /** Contato que o portal recebe junto de cada anúncio. */
  email: string;
  telefone: string | null;
  /** Vitrine da organização, sem barra no fim. */
  siteUrl: string;
}

export interface VrsyncInput {
  anunciante: VrsyncPublisher;
  imoveis: readonly VrsyncListing[];
  geradoEm: Date;
}

export interface VrsyncFeed {
  xml: string;
  incluidos: string[];
  /** Publicados que o portal recusaria (aviso no painel). */
  foraDoFeed: { listingId: string; motivo: string }[];
}

const isHome = (tipo: VrsyncListing['tipo']) =>
  tipo === 'apartamento' || tipo === 'casa' || tipo === 'sobrado';

/** Tudo o que impede o imóvel de entrar no feed; vazio = entra. */
export function vrsyncIssues(listing: VrsyncListing): string[] {
  const { tipo, finalidade, preco, areaUtil, areaTotal, quartos, banheiros } = listing;
  const title = plainText(listing.titulo).length;
  const description = plainText(listing.descricao).length;
  const rooms = isHome(tipo)
    ? quartos === null || banheiros === null
    : tipo === 'comercial' && banheiros === null;
  const rules: [boolean, string][] = [
    [!finalidade || !tipo, 'Informe finalidade e tipo'],
    [
      title < TITLE_MIN || title > TITLE_MAX,
      `O título precisa de ${TITLE_MIN} a ${TITLE_MAX} caracteres`,
    ],
    [
      listing.fotos.length < MIN_PHOTOS_FOR_PORTALS,
      `Os portais exigem ${MIN_PHOTOS_FOR_PORTALS} fotos ou mais`,
    ],
    [
      description < VRSYNC_DESCRIPTION_MIN || description > VRSYNC_DESCRIPTION_MAX,
      `A descrição precisa de ${VRSYNC_DESCRIPTION_MIN} a ${VRSYNC_DESCRIPTION_MAX} caracteres`,
    ],
    [!preco, 'Informe o preço'],
    [!(areaUtil ?? areaTotal), 'Informe a área'],
    [rooms, isHome(tipo) ? 'Informe quartos e banheiros' : 'Informe os banheiros'],
    [!/^\d{8}$/.test(listing.cep ?? ''), 'Informe o CEP'],
    [
      !listing.bairro?.trim() ||
        !listing.cidade?.trim() ||
        !ufFromCodigoIbge(listing.codigoIbge ?? ''),
      'Informe bairro e cidade',
    ],
  ];
  return rules.flatMap(([failed, message]) => (failed ? [message] : []));
}

/** Inteiro sem separadores, como o VRSync pede para valores e áreas. */
const integer = (value: number | null) => (value === null ? null : String(Math.round(value)));
const positive = (value: number | null) =>
  value === null ? null : String(Math.max(1, Math.round(value)));

const money = (name: string, value: string | null, extra: Record<string, string> = {}) =>
  element(name, value, { currency: 'BRL', ...extra });
const area = (name: string, value: number | null) =>
  element(name, positive(value), { unit: 'square metres' });

function details(listing: VrsyncListing, { nome, creci }: VrsyncPublisher): string {
  const { tipo, finalidade, preco, areaUtil, areaTotal } = listing;
  const land = tipo === 'terreno';
  const flat = tipo === 'apartamento';
  const house = tipo === 'casa' || tipo === 'sobrado';
  const built = (value: number | null) => (land ? null : integer(value));
  const features = new Set(
    [
      ...listing.caracteristicas.map((key) => (FEATURE as Record<string, string | null>)[key]),
      listing.aceitaPet ? 'Pets Allowed' : null,
      listing.mobiliado ? 'Furnished' : null,
    ].filter((value): value is string => !!value),
  );
  // O VRSync não tem campo de CRECI: vai ao fim da descrição.
  const signed = `${plainText(listing.descricao)}\n\n${plainText(nome)} · ${creci}`;
  const description = escapeLineBreaks(signed);
  return element(
    'Details',
    [
      element('UsageType', tipo === 'comercial' ? 'Commercial' : 'Residential'),
      element('PropertyType', PROPERTY_TYPE[tipo!]),
      element('Description', cdata(description)),
      finalidade === 'venda'
        ? money('ListPrice', positive(preco))
        : money('RentalPrice', positive(preco), { period: 'Monthly' }),
      area('LotArea', land ? (areaTotal ?? areaUtil) : house ? areaTotal : null),
      area('LivingArea', land ? null : (areaUtil ?? areaTotal)),
      money('PropertyAdministrationFee', integer(listing.condominio)),
      money('Iptu', integer(listing.iptuAnual), { period: 'Yearly' }),
      element('Bedrooms', built(listing.quartos)),
      element('Bathrooms', built(listing.banheiros)),
      element('Floors', flat ? integer(listing.pavimentos) : null),
      element('UnitFloor', flat && (listing.andar ?? -1) >= 0 ? integer(listing.andar) : null),
      element('Suites', built(listing.suites)),
      element('Garage', built(listing.vagas)),
      element('YearBuilt', land ? null : integer(listing.ano)),
      element(
        'Features',
        features.size ? [...features].map((name) => element('Feature', name)).join('') : null,
      ),
    ].join(''),
  );
}

/** Formatação que o Grupo OLX aceita na descrição: entidades HTML. */
const escapeLineBreaks = (value: string) => value.replaceAll('\n', '&lt;br&gt;');

function location(listing: VrsyncListing): string {
  const { nivelLocalizacao: level, cidade, bairro, rua } = listing;
  const uf = ufFromCodigoIbge(listing.codigoIbge!)!;
  // Coordenada só no nível exata (RF-48). Desbloqueio por visitante não existe no feed.
  const point = level === 'exata' ? listing.geom : null;
  const named = (name: string, value: string | null) =>
    element(name, value?.trim() ? cdata(value.trim()) : null);
  return element(
    'Location',
    [
      element('Country', 'Brasil', { abbreviation: 'BR' }),
      element('State', cdata(STATE_NAME[uf] ?? uf), { abbreviation: uf }),
      named('City', cidade),
      named('Neighborhood', bairro),
      named('Address', rua),
      named('StreetNumber', listing.numero),
      named('Complement', listing.complemento),
      element('PostalCode', formatCep(listing.cep!)),
      element('Latitude', point ? point.lat.toFixed(7) : null),
      element('Longitude', point ? point.lon.toFixed(7) : null),
    ].join(''),
    { displayAddress: DISPLAY_ADDRESS[level] },
  );
}

function media(listing: VrsyncListing, video: string | undefined): string {
  // A capa primeiro: é a foto principal do anúncio.
  const photos = [...listing.fotos].sort((a, b) => Number(b.capa) - Number(a.capa));
  return element(
    'Media',
    [
      textElement('Item', video ?? null, { medium: 'video' }),
      ...photos.map(({ url }, index) =>
        textElement('Item', url, { medium: 'image', ...(index === 0 && { primary: 'true' }) }),
      ),
    ].join(''),
  );
}

function contact({ nome, email, telefone, siteUrl }: VrsyncPublisher): string {
  return element(
    'ContactInfo',
    [
      element('Name', cdata(nome)),
      textElement('Email', email),
      textElement('Website', siteUrl),
      textElement('Telephone', telefone ? formatPhone(telefone) : null),
    ].join(''),
  );
}

function entry(listing: VrsyncListing, publisher: VrsyncPublisher): string {
  const { video, tour } = tourMedia(listing.tourUrl);
  return element(
    'Listing',
    [
      textElement('ListingID', listing.codigo),
      element('Title', cdata(plainText(listing.titulo).replaceAll('\n', ' '))),
      element('TransactionType', listing.finalidade === 'venda' ? 'For Sale' : 'For Rent'),
      // Destaque pago dos portais não é escolha do corretor no MVP.
      element('PublicationType', 'STANDARD'),
      textElement('DetailViewUrl', `${publisher.siteUrl}/${listing.slug}-${listing.codigo}`),
      media(listing, video),
      details(listing, publisher),
      location(listing),
      contact(publisher),
      element('VirtualTourLink', tour ? escapeXml(tour) : null),
    ].join(''),
  );
}

const NAMESPACE = 'http://www.vivareal.com/schemas/1.0/VRSync';

function header({ anunciante, geradoEm }: VrsyncInput): string {
  // `AAAA-MM-DDTHH:MM:SS` no horário de Brasília.
  const local = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'medium',
  });
  return element(
    'Header',
    [
      element('Provider', 'Imobiliary'),
      element('Email', 'suporte@imobiliary.com.br'),
      element('ContactName', cdata(anunciante.nome)),
      element('PublishDate', local.format(geradoEm).replace(' ', 'T')),
    ].join(''),
  );
}

export function buildVrsyncFeed(input: VrsyncInput): VrsyncFeed {
  const incluidos: string[] = [];
  const foraDoFeed: VrsyncFeed['foraDoFeed'] = [];
  const entries: string[] = [];
  for (const listing of input.imoveis) {
    if (!(FEED_STATUSES as readonly string[]).includes(listing.status)) continue;
    const issues = vrsyncIssues(listing);
    if (issues.length) {
      const motivo = issues.join('. ').slice(0, VRSYNC_REASON_MAX);
      foraDoFeed.push({ listingId: listing.id, motivo });
      continue;
    }
    incluidos.push(listing.id);
    entries.push(entry(listing, input.anunciante));
  }
  const root = [
    `<ListingDataFeed xmlns="${NAMESPACE}"`,
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
    `xsi:schemaLocation="${NAMESPACE} http://xml.vivareal.com/vrsync.xsd">`,
  ].join(' ');
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    root,
    header(input),
    '<Listings>',
    ...entries,
    '</Listings>',
    '</ListingDataFeed>',
    '',
  ].join('\n');
  return { xml, incluidos, foraDoFeed };
}
