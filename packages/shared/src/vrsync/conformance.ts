// Só para testes: lê o XML com um analisador estrito e confere o formato documentado em
// developers.grupozap.com/feeds/vrsync (consultado em 02/12/2026). O XSD citado no cabeçalho
// (xml.vivareal.com/vrsync.xsd) não respondeu, e o validador do Grupo OLX é manual.
import { SaxesParser } from 'saxes';

export interface Node {
  name: string;
  attributes: Record<string, string>;
  children: Node[];
  text: string;
}

/** Lança erro se o XML não for bem formado. */
export function parseXml(xml: string): Node {
  const parser = new SaxesParser();
  const top: Node = { name: '', attributes: {}, children: [], text: '' };
  const stack = [top];
  const append = (text: string) => (stack.at(-1)!.text += text);
  parser.on('opentag', ({ name, attributes }) => {
    const node: Node = { name, attributes: { ...attributes }, children: [], text: '' };
    stack.at(-1)!.children.push(node);
    stack.push(node);
  });
  parser.on('closetag', () => void stack.pop());
  parser.on('text', append);
  parser.on('cdata', append);
  parser.write(xml).close();
  return top.children[0]!;
}

export const all = (node: Node | undefined, name: string): Node[] =>
  node?.children.filter((child) => child.name === name) ?? [];
export const child = (node: Node | undefined, name: string): Node | undefined => all(node, name)[0];
export const textOf = (node: Node | undefined, ...path: string[]): string | undefined =>
  path.reduce(child, node)?.text.trim();
export const listingsOf = (xml: string): Node[] => all(child(parseXml(xml), 'Listings'), 'Listing');

const list = (values: string) => new Set(values.split(', '));
const LISTING = list(
  'ListingID, Title, TransactionType, PublicationType, DetailViewUrl, Media, Details, Location, ContactInfo, VirtualTourLink',
);
const DETAILS = list(
  'UsageType, PropertyType, Description, ListPrice, RentalPrice, LotArea, LivingArea, PropertyAdministrationFee, Iptu, Bedrooms, Bathrooms, Floors, UnitFloor, Suites, Garage, YearBuilt, Features',
);
const LOCATION = list(
  'Country, State, City, Zone, Neighborhood, Address, StreetNumber, Complement, PostalCode, Latitude, Longitude',
);
const PROPERTY_TYPES = list(
  'Residential / Apartment, Residential / Home, Residential / Condo, Residential / Village House, Residential / Farm Ranch, Residential / Penthouse, Residential / Flat, Residential / Kitnet, Residential / Studio, Residential / Loft, Residential / Land Lot, Residential / Agricultural, Residential / Sobrado, Commercial / Consultorio, Commercial / Edificio Residencial, Commercial / Industrial, Commercial / Garage, Commercial / Hotel, Commercial / Building, Commercial / Corporate Floor, Commercial / Land Lot, Commercial / Business, Commercial / Edificio Comercial, Commercial / Office',
);
/** Recorte da lista oficial: os valores que o mapeamento pode usar. */
export const OFFICIAL_FEATURES = list(
  'Balcony, Gourmet Balcony, Gourmet Area, BBQ, Pool, Gym, Party Room, Playground, Sports Court, Sauna, Concierge 24h, Elevator, Disabled Access, Warehouse, Bicycles Place, Laundry, Kitchen Cabinets, Planned Furniture, Closet, Home Office, Cooling, Solar Energy, High Ceiling Height, Backyard, Edicule, Pets Allowed, Furnished',
);

/** Problemas encontrados; lista vazia = conforme. */
export function conformance(xml: string): string[] {
  const problems: string[] = [];
  const check = (ok: unknown, message: string) => {
    if (!ok) problems.push(message);
  };
  check(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), 'declaração XML');
  const root = parseXml(xml);
  check(root.name === 'ListingDataFeed', 'raiz');
  check(root.attributes.xmlns === 'http://www.vivareal.com/schemas/1.0/VRSync', 'namespace');
  check(root.attributes['xsi:schemaLocation']?.endsWith('vrsync.xsd'), 'schemaLocation');
  check(root.children.map((node) => node.name).join() === 'Header,Listings', 'Header e Listings');
  const header = child(root, 'Header');
  for (const name of ['Provider', 'Email', 'ContactName']) {
    check(textOf(header, name), `Header/${name}`);
  }
  check(
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(textOf(header, 'PublishDate') ?? ''),
    'PublishDate',
  );

  const ids = new Set<string>();
  for (const listing of listingsOf(xml)) {
    const id = textOf(listing, 'ListingID') ?? '';
    const at = (ok: unknown, message: string) => check(ok, `${id}: ${message}`);
    const known = (node: Node | undefined, names: Set<string>) =>
      node?.children.forEach((c) => at(names.has(c.name), `elemento ${c.name}`));
    at(id.length >= 1 && id.length <= 50 && !ids.has(id), 'ListingID');
    ids.add(id);
    known(listing, LISTING);
    const title = textOf(listing, 'Title') ?? '';
    at(title.length >= 10 && title.length <= 100 && !/<[a-z]/i.test(title), 'Title');
    const transaction = textOf(listing, 'TransactionType');
    at(transaction === 'For Sale' || transaction === 'For Rent', 'TransactionType');
    at(textOf(listing, 'PublicationType') === 'STANDARD', 'PublicationType');

    const items = all(child(listing, 'Media'), 'Item');
    const images = items.filter((item) => item.attributes.medium === 'image');
    const videos = items.filter((item) => item.attributes.medium === 'video');
    at(images.length >= 5, 'menos de 5 fotos');
    at(images.filter((item) => item.attributes.primary === 'true').length === 1, 'foto principal');
    for (const { text } of images) at(/^https:\/\/\S+\.jpg$/.test(text), 'foto JPG em HTTPS');
    at(videos.length <= 1 && videos.every((v) => v.text.includes('youtube.com')), 'vídeo');
    at(images.length + videos.length === items.length, 'tipo de mídia');

    const details = child(listing, 'Details');
    known(details, DETAILS);
    const type = textOf(details, 'PropertyType') ?? '';
    at(PROPERTY_TYPES.has(type), 'PropertyType');
    const description = textOf(details, 'Description') ?? '';
    at(description.length >= 50 && !/<[a-z]/i.test(description), 'Description');
    const sale = transaction === 'For Sale';
    const price = child(details, sale ? 'ListPrice' : 'RentalPrice');
    at(price && /^[1-9]\d*$/.test(price.text) && price.attributes.currency === 'BRL', 'preço');
    at(!child(details, sale ? 'RentalPrice' : 'ListPrice'), 'preço do outro negócio');
    for (const name of ['PropertyAdministrationFee', 'Iptu']) {
      for (const node of all(details, name)) {
        at(/^\d+$/.test(node.text) && node.attributes.currency === 'BRL', name);
      }
    }
    const land = type.endsWith('Land Lot');
    const area = child(details, land ? 'LotArea' : 'LivingArea');
    at(area && /^[1-9]\d*$/.test(area.text) && area.attributes.unit === 'square metres', 'área');
    if (/Apartment|Home|Sobrado/.test(type)) {
      at(textOf(details, 'Bedrooms') && textOf(details, 'Bathrooms'), 'quartos e banheiros');
    }
    for (const feature of all(child(details, 'Features'), 'Feature')) {
      at(OFFICIAL_FEATURES.has(feature.text), `Feature ${feature.text}`);
    }

    const location = child(listing, 'Location');
    known(location, LOCATION);
    const display = location?.attributes.displayAddress ?? '';
    at(['All', 'Street', 'Neighborhood'].includes(display), 'displayAddress');
    at(child(location, 'Country')?.attributes.abbreviation === 'BR', 'Country');
    at(/^[A-Z]{2}$/.test(child(location, 'State')?.attributes.abbreviation ?? ''), 'State');
    for (const name of ['State', 'City', 'Neighborhood']) at(textOf(location, name), name);
    at(/^\d{5}-\d{3}$/.test(textOf(location, 'PostalCode') ?? ''), 'PostalCode');
    const coordinates = [child(location, 'Latitude'), child(location, 'Longitude')];
    at(coordinates.filter(Boolean).length !== 1, 'coordenada pela metade');
    at(display === 'All' || !coordinates.some(Boolean), 'coordenada fora do nível exata');

    const contact = child(listing, 'ContactInfo');
    at(textOf(contact, 'Name') && textOf(contact, 'Email')?.includes('@'), 'ContactInfo');
  }
  return problems;
}
