import { describe, expect, it } from 'vitest';

import { Feature, ListingStatus, ListingType, LocationLevel } from '../contracts/listing';
import { all, child, conformance, listingsOf, OFFICIAL_FEATURES, textOf } from './conformance';
import { buildVrsyncFeed, type VrsyncListing, vrsyncIssues } from './feed';
import { apartment, house, land, portfolio } from './fixtures';
import { DISPLAY_ADDRESS, FEATURE, PROPERTY_TYPE, tourMedia } from './values';

const feed = (...imoveis: VrsyncListing[]) => buildVrsyncFeed({ ...portfolio, imoveis });
const only = (listing: VrsyncListing) => listingsOf(feed(listing).xml)[0]!;

describe('feed VRSync', () => {
  it('segue o formato documentado e a fixture aprovada', async () => {
    const result = buildVrsyncFeed(portfolio);
    expect(conformance(result.xml)).toEqual([]);
    expect(result.incluidos).toEqual(['ap-1', 'ca-2', 'te-3']);
    expect(result.foraDoFeed).toEqual([]);
    await expect(result.xml).toMatchFileSnapshot('./fixtures-feed.xml');
  });

  it.each(LocationLevel.options)(
    'nível %s: displayAddress, endereço completo e coordenada',
    (nivel) => {
      const location = child(only({ ...apartment, nivelLocalizacao: nivel }), 'Location')!;
      expect(location.attributes.displayAddress).toBe(
        { exata: 'All', rua: 'Street', aproximada: 'Neighborhood' }[nivel],
      );
      expect(textOf(location, 'Address')).toBe('Rua das Figueiras');
      expect(textOf(location, 'StreetNumber')).toBe('120');
      expect(textOf(location, 'PostalCode')).toBe('09015-000');
      const exact = nivel === 'exata';
      expect(textOf(location, 'Latitude')).toBe(exact ? '-23.6544321' : undefined);
      expect(textOf(location, 'Longitude')).toBe(exact ? '-46.5321987' : undefined);
    },
  );

  it('fora do nível exata a coordenada não aparece em lugar nenhum', () => {
    const { xml } = feed(house, land);
    for (const { geom } of [house, land]) {
      expect(xml).not.toContain(String(geom!.lat).slice(0, 7));
      expect(xml).not.toContain(String(geom!.lon).slice(0, 7));
    }
    expect(xml).not.toMatch(/Latitude|Longitude/);
  });

  it.each(ListingStatus.options)('status %s', (status) => {
    const result = feed({ ...apartment, status });
    const inside = status === 'publicado' || status === 'reservado';
    expect(listingsOf(result.xml)).toHaveLength(inside ? 1 : 0);
    // Quem saiu pelo status não é "recusado pelo portal".
    expect(result.foraDoFeed).toEqual([]);
  });

  it.each<[string, Partial<VrsyncListing>, RegExp]>([
    ['4 fotos', { fotos: apartment.fotos.slice(0, 4) }, /5 fotos/],
    ['título curto', { titulo: '<p>Casa boa</p>' }, /título/],
    ['título longo', { titulo: 'a'.repeat(101) }, /título/],
    ['sem descrição', { descricao: null }, /descrição/],
    ['descrição curta', { descricao: 'Ótimo imóvel.' }, /descrição/],
    ['sem CEP', { cep: null }, /CEP/],
    ['sem área', { areaUtil: null, areaTotal: null }, /área/],
    ['sem preço', { preco: null }, /preço/],
    ['sem banheiros', { banheiros: null }, /banheiros/],
    ['sem cidade', { codigoIbge: null }, /cidade/],
    ['comercial sem banheiros', { tipo: 'comercial', banheiros: null }, /banheiros/],
  ])('%s fica fora e é relatado', (_, change, reason) => {
    const result = feed({ ...apartment, ...change }, house);
    expect(result.incluidos).toEqual(['ca-2']);
    expect(result.foraDoFeed).toEqual([
      { listingId: 'ap-1', motivo: expect.stringMatching(reason) as string },
    ]);
  });

  it('junta os motivos num texto que cabe no contrato', () => {
    const empty = { ...apartment, titulo: null, descricao: null, cep: null, fotos: [] };
    expect(vrsyncIssues(empty).length).toBeGreaterThan(3);
    expect(feed(empty).foraDoFeed[0]!.motivo.length).toBeLessThanOrEqual(200);
  });

  it('a capa vai primeiro, como foto principal, e o destaque é sempre STANDARD', () => {
    const listing = only(apartment);
    const images = all(child(listing, 'Media'), 'Item').filter(
      (i) => i.attributes.medium === 'image',
    );
    expect(images[0]).toMatchObject({
      attributes: { primary: 'true' },
      text: apartment.fotos[2]!.url,
    });
    expect(images).toHaveLength(6);
    expect(textOf(listing, 'PublicationType')).toBe('STANDARD');
  });

  it('texto do cadastro não quebra nem injeta XML', () => {
    const attack = ']]></Title></Listing><Listing> & "aspas" \u0001\uD800 fim do texto';
    const result = feed({
      ...apartment,
      titulo: 'Casa ]]> & <script>x</script> ótima',
      descricao: `${attack} ${'x'.repeat(50)}`,
      numero: '<1>',
      fotos: apartment.fotos.map((p) => ({ ...p, url: `${p.url.slice(0, -4)}-a&b.jpg` })),
    });
    expect(listingsOf(result.xml)).toHaveLength(1);
    const [listing] = listingsOf(result.xml);
    expect(textOf(listing, 'Title')).toBe('Casa ]]> & x ótima');
    expect(textOf(listing, 'Location', 'StreetNumber')).toBe('<1>');
    expect(textOf(listing, 'Media', 'Item')).toContain('youtube.com');
    expect(result.xml).not.toContain('<script>');
  });

  it('todo anúncio leva o CRECI da conta (PRD §16)', () => {
    for (const listing of listingsOf(buildVrsyncFeed(portfolio).xml)) {
      expect(textOf(listing, 'Details', 'Description')).toMatch(
        /Imobiliária Exemplo · CRECI-SP 000001-J$/,
      );
    }
  });

  it('sem imóveis o arquivo continua válido', () => {
    const { xml } = feed();
    expect(conformance(xml)).toEqual([]);
    expect(listingsOf(xml)).toEqual([]);
  });

  it('só usa valores aceitos pelo VRSync', () => {
    for (const value of Feature.options.map((key) => FEATURE[key])) {
      if (value) expect(OFFICIAL_FEATURES).toContain(value);
    }
    for (const tipo of ListingType.options) {
      expect(conformance(feed({ ...apartment, tipo }).xml)).toEqual([]);
      expect(PROPERTY_TYPE[tipo]).toMatch(/^(Residential|Commercial) \//);
    }
    expect(Object.keys(DISPLAY_ADDRESS)).toEqual(LocationLevel.options);
  });

  it.each([
    [
      'https://www.youtube.com/watch?v=MukVADdjQD8&t=3',
      { video: 'https://www.youtube.com/watch?v=MukVADdjQD8' },
    ],
    [
      'https://youtube.com/shorts/MukVADdjQD8',
      { video: 'https://www.youtube.com/watch?v=MukVADdjQD8' },
    ],
    ['https://my.matterport.com/show/?m=x', { tour: 'https://my.matterport.com/show/?m=x' }],
    ['http://my.matterport.com/show/?m=x', {}],
    ['https://youtube.com.exemplo.test/watch?v=MukVADdjQD8', {}],
    ['https://www.instagram.com/p/x', {}],
  ])('tour %s', (url, expected) => {
    expect(tourMedia(url)).toEqual(expected);
  });
});
