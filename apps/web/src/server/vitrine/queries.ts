// Leitura pública do banco (E07): sempre `withPublicHost` + `listingPublic`, que não alcançam a
// coordenada exata, o número, o complemento nem o CEP (RNF-20). Toda saída é validada pelo contrato.
import {
  type Database,
  listingPhoto,
  listingPublic,
  organization,
  type Transaction,
  user,
  withPublicHost,
} from '@imobiliary/db';
import { log } from '@imobiliary/observability';
import {
  APPROXIMATE_RADIUS_M,
  BrokerProfilePublic,
  type Filters,
  ListingCard,
  type ListingFeatureCollection,
  ListingPublic,
  OrgPublic,
  PHOTO_MAX_PER_LISTING,
  PHOTO_VARIANT_WIDTHS,
  toListingFeature,
  ufFromCodigoIbge,
} from '@imobiliary/shared/contracts';
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, type SQL, sql } from 'drizzle-orm';
import type { VitrineHeader } from '../../features/vitrine/tipos';

export interface VitrineHost {
  host: string;
  /** Domínio das vitrines `{slug}.<base>`. */
  baseDomain: string;
}

export interface Read<T> {
  /** Marca o cache: vem da mesma transação que leu os dados. */
  orgId: string;
  body: T;
}

type ListingRow = typeof listingPublic.$inferSelect;

const photoColumns = {
  listingId: listingPhoto.listingId,
  photoId: sql<string>`${listingPhoto.id}`.as('foto_id'),
  largura: listingPhoto.largura,
  altura: listingPhoto.altura,
  comodoIa: listingPhoto.comodoIa,
  comodoEditado: listingPhoto.comodoEditado,
};

interface PhotoRow {
  photoId: string;
  largura: number | null;
  altura: number | null;
  comodoIa: string | null;
  comodoEditado: string | null;
}

const hasSize = and(isNotNull(listingPhoto.largura), isNotNull(listingPhoto.altura));

/** Variantes públicas, sem EXIF, que o E10-05 serve neste caminho; a chave do R2 nunca sai. */
const photoUrls = (id: string) =>
  Object.fromEntries(
    PHOTO_VARIANT_WIDTHS.map((width) => [`w${width}`, `/fotos/${id}-${width}.webp`]),
  );

const toPhoto = ({ photoId, largura, altura, comodoIa, comodoEditado }: PhotoRow) => ({
  id: photoId,
  largura,
  altura,
  comodo: comodoEditado ?? comodoIa,
  urls: photoUrls(photoId),
});

function toLocation(row: ListingRow) {
  const place = {
    ponto: { lat: row.geomPublica.lat, lon: row.geomPublica.lon },
    bairro: row.bairro,
    cidade: row.cidade,
    uf: ufFromCodigoIbge(row.codigoIbge ?? ''),
    codigoIbge: row.codigoIbge,
  };
  const nivel = row.nivelLocalizacao;
  if (nivel === 'exata') return { nivel, ...place, rua: row.rua, buildingRef: row.buildingRef };
  if (nivel === 'rua') return { nivel, ...place, rua: row.rua };
  return { nivel, ...place, raioM: APPROXIMATE_RADIUS_M };
}

const toCard = (row: ListingRow, cover: PhotoRow | undefined) => ({
  id: row.id,
  codigo: row.codigo,
  slug: row.slug,
  status: row.status,
  finalidade: row.finalidade,
  tipo: row.tipo,
  titulo: row.titulo,
  preco: row.preco,
  areaUtil: row.areaUtil,
  areaTotal: row.areaTotal,
  quartos: row.quartos ?? 0,
  vagas: row.vagas ?? 0,
  pavimentos: row.pavimentos,
  localizacao: toLocation(row),
  capa: cover ? toPhoto(cover) : null,
  publicadoEm: row.publicadoEm.toISOString(),
  atualizadoEm: row.atualizadoEm.toISOString(),
});

/** Registro fora do contrato fica de fora, sem derrubar a vitrine. Só o id vai para o log. */
const invalid = (listingId: string, campos: PropertyKey[][]) =>
  log.error({
    outcome: 'vitrine-listing-invalid',
    listingId,
    campos: campos.map((path) => path.join('.')),
  });

const area = sql`coalesce(${listingPublic.areaUtil}, ${listingPublic.areaTotal})`;

function conditions(filtros: Filters): SQL | undefined {
  const { finalidade, tipos, cidade, bairros, precoMin, precoMax } = filtros;
  const { quartosMin, vagasMin, areaMin } = filtros;
  const p = listingPublic;
  return and(
    finalidade && eq(p.finalidade, finalidade),
    tipos?.length ? inArray(p.tipo, tipos) : undefined,
    cidade ? eq(p.cidade, cidade) : undefined,
    bairros?.length ? inArray(p.bairro, bairros) : undefined,
    precoMin === undefined ? undefined : gte(p.preco, precoMin),
    precoMax === undefined ? undefined : lte(p.preco, precoMax),
    quartosMin === undefined ? undefined : sql`coalesce(${p.quartos}, 0) >= ${quartosMin}`,
    vagasMin === undefined ? undefined : sql`coalesce(${p.vagas}, 0) >= ${vagasMin}`,
    areaMin === undefined ? undefined : sql`${area} >= ${areaMin}`,
  );
}

/** Relevância: à venda ou para alugar antes de vendidos e alugados; depois, os mais novos. */
function ordering({ ordem }: Filters): SQL[] {
  const p = listingPublic;
  const sorted = {
    relevancia: [sql`${p.status} IN ('vendido', 'alugado')`, desc(p.publicadoEm)],
    preco_asc: [sql`${p.preco} ASC NULLS LAST`],
    preco_desc: [sql`${p.preco} DESC NULLS LAST`],
    area_asc: [sql`${area} ASC NULLS LAST`],
    area_desc: [sql`${area} DESC NULLS LAST`],
  }[ordem ?? 'relevancia'];
  return [...sorted, asc(p.id)];
}

/** Uma consulta: imóveis e a capa de cada um. */
export function portfolioQuery(tx: Transaction, filtros: Filters) {
  const cover = tx
    .selectDistinctOn([listingPhoto.listingId], photoColumns)
    .from(listingPhoto)
    .where(hasSize)
    .orderBy(listingPhoto.listingId, desc(listingPhoto.capa), listingPhoto.ordem, listingPhoto.id)
    .as('capa');
  return tx
    .select()
    .from(listingPublic)
    .leftJoin(cover, eq(cover.listingId, listingPublic.id))
    .where(conditions(filtros))
    .orderBy(...ordering(filtros));
}

/** `null` = host desconhecido. */
export function readPortfolio(
  db: Database,
  { host, baseDomain }: VitrineHost,
  filtros: Filters,
): Promise<Read<ListingFeatureCollection> | null> {
  return withPublicHost(
    db,
    host,
    async (tx, org) => {
      const rows = await portfolioQuery(tx, filtros);
      const features = rows.flatMap(({ listing_public: row, capa }) => {
        const card = ListingCard.safeParse(toCard(row, capa ?? undefined));
        if (card.success) return [toListingFeature(card.data)];
        invalid(
          row.id,
          card.error.issues.map((issue) => issue.path),
        );
        return [];
      });
      return { orgId: org.orgId, body: { type: 'FeatureCollection' as const, features } };
    },
    { baseDomain },
  );
}

/**
 * Quem anuncia (RF-03): a organização e, na conta autônoma, o corretor dono do CRECI dela.
 * Logo e foto ainda não têm URL pública (E10-05); telefone e e-mail não são lidos aqui.
 * `null` = host desconhecido; `body: null` = organização fora do contrato.
 */
export function readHeader(
  db: Database,
  { host, baseDomain }: VitrineHost,
): Promise<Read<VitrineHeader | null> | null> {
  return withPublicHost(
    db,
    host,
    async (tx, { orgId, creciValidado }) => {
      // A vitrine só é pública com o CRECI aprovado (RF-01); os outros estados são do E07-11.
      if (!creciValidado) return { orgId, body: null };
      const [row] = await tx
        .select({
          slug: organization.slug,
          tipo: organization.tipo,
          nome: organization.nome,
          nomeVitrine: organization.nomeVitrine,
          numero: organization.creciNumero,
          uf: organization.creciUf,
          creciTipo: organization.creciTipo,
        })
        .from(organization)
        .where(eq(organization.id, orgId));
      const org = OrgPublic.safeParse({
        slug: row?.slug,
        tipo: row?.tipo,
        nomeVitrine: row?.nomeVitrine ?? row?.nome,
        logoUrl: null,
        creci: { numero: row?.numero, uf: row?.uf, tipo: row?.creciTipo },
        exemplo: false,
      });
      if (!org.success) {
        log.error({ outcome: 'vitrine-header-invalid', orgId });
        return { orgId, body: null };
      }
      if (org.data.tipo !== 'autonomo') return { orgId, body: { org: org.data, corretor: null } };
      // A política do papel público só mostra membros ativos desta organização.
      const [owner] = await tx
        .select({
          nome: user.nome,
          bio: user.bio,
          bairrosAtendidos: user.bairrosAtendidos,
          redes: user.redes,
        })
        .from(user)
        .where(and(eq(user.creci, org.data.creci.numero), eq(user.creciUf, org.data.creci.uf)))
        .orderBy(user.id)
        .limit(1);
      const corretor = BrokerProfilePublic.safeParse({
        ...owner,
        fotoUrl: null,
        creci: org.data.creci,
        telefone: null,
        email: null,
      });
      return { orgId, body: { org: org.data, corretor: corretor.success ? corretor.data : null } };
    },
    { baseDomain },
  );
}

/** Corretor responsável e imobiliária (RF-15). Sem CRECI de corretor, a ficha não sai. */
async function readAdvertiser(tx: Transaction, orgId: string, brokerId: string) {
  const [row] = await tx
    .select({
      tipo: organization.tipo,
      nomeVitrine: organization.nomeVitrine,
      orgCreci: organization.creciNumero,
      orgUf: organization.creciUf,
      orgCreciTipo: organization.creciTipo,
      nome: user.nome,
      creci: user.creci,
      creciUf: user.creciUf,
    })
    .from(organization)
    .leftJoin(user, eq(user.id, brokerId))
    .where(eq(organization.id, orgId));
  if (!row) return null;
  // No autônomo, o CRECI da conta é o do próprio corretor.
  const own = row.creci && row.creciUf ? { numero: row.creci, uf: row.creciUf } : null;
  const account = { numero: row.orgCreci, uf: row.orgUf };
  const creci = own ?? (row.orgCreciTipo === 'F' ? account : null);
  return {
    corretor: { nome: row.nome, fotoUrl: null, creci: creci && { ...creci, tipo: 'F' } },
    imobiliaria:
      row.tipo === 'imobiliaria'
        ? { nome: row.nomeVitrine, creci: { ...account, tipo: row.orgCreciTipo } }
        : null,
  };
}

/** `null` = host desconhecido; `body: null` = imóvel que esta vitrine não mostra. */
export function readListing(
  db: Database,
  { host, baseDomain }: VitrineHost,
  id: string,
): Promise<Read<ListingPublic | null> | null> {
  return withPublicHost(
    db,
    host,
    async (tx, { orgId }) => {
      const [row] = await tx.select().from(listingPublic).where(eq(listingPublic.id, id));
      if (!row) return { orgId, body: null };
      const advertiser = await readAdvertiser(tx, orgId, row.responsavelId);
      const photos = await tx
        .select({ ...photoColumns, capa: listingPhoto.capa })
        .from(listingPhoto)
        .where(and(eq(listingPhoto.listingId, id), hasSize))
        .orderBy(listingPhoto.ordem, listingPhoto.id)
        .limit(PHOTO_MAX_PER_LISTING);
      const listing = ListingPublic.safeParse({
        ...toCard(row, photos.find((photo) => photo.capa) ?? photos[0]),
        descricao: row.descricao,
        condominio: row.condominio,
        iptuAnual: row.iptuAnual,
        suites: row.suites,
        banheiros: row.banheiros,
        andar: row.andar,
        ano: row.ano,
        aceitaPet: row.aceitaPet,
        mobiliado: row.mobiliado,
        caracteristicas: row.caracteristicas,
        tourUrl: row.tourUrl,
        fotos: photos.map(toPhoto),
        ...advertiser,
      });
      if (listing.success) return { orgId, body: listing.data };
      invalid(
        id,
        listing.error.issues.map((issue) => issue.path),
      );
      return { orgId, body: null };
    },
    { baseDomain },
  );
}
