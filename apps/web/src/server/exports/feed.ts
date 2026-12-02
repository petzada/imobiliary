// Feed VRSync (RF-48): leitura da carteira e token da URL privada. Lê a tabela `listing` (com o
// endereço completo) sempre no escopo de uma organização. Sem APIs do Worker: testável com o banco.
import {
  auditLog,
  BASE_DOMAIN,
  type Database,
  feedExport,
  listing,
  listingPhoto,
  membership,
  organization,
  resolveFeedToken,
  type Transaction,
  user,
  withOrg,
} from '@imobiliary/db';
import { type FeedExport, httpPath } from '@imobiliary/shared/contracts';
import { formatCreci } from '@imobiliary/shared/format';
import {
  buildVrsyncFeed,
  FEED_STATUSES,
  type VrsyncFeed,
  type VrsyncInput,
} from '@imobiliary/shared/vrsync';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

const BLOCKED = 'A conta precisa de CRECI validado e estar no ar';

/** Contato que vai ao portal: o dono da conta. */
async function readContact(tx: Transaction, orgId: string) {
  const [contact] = await tx
    .select({ email: user.email, telefone: user.telefone })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .where(
      and(
        eq(membership.orgId, orgId),
        eq(membership.ativo, true),
        inArray(membership.papel, ['owner', 'admin']),
      ),
    )
    .orderBy(sql`${membership.papel} <> 'owner'`, membership.criadoEm)
    .limit(1);
  if (!contact) throw new Error('Organização sem responsável ativo');
  return contact;
}

async function readPortfolio(tx: Transaction, orgId: string) {
  const [org] = await tx.select().from(organization).where(eq(organization.id, orgId));
  if (!org) throw new Error('Organização não encontrada');
  const inFeed = and(
    eq(listing.orgId, orgId),
    inArray(listing.status, [...FEED_STATUSES]),
    isNull(listing.excluidoEm),
  );
  const rows = await tx.select().from(listing).where(inFeed).orderBy(listing.codigo);
  const photos = await tx
    .select({ id: listingPhoto.id, listingId: listingPhoto.listingId, capa: listingPhoto.capa })
    .from(listingPhoto)
    .innerJoin(listing, eq(listing.id, listingPhoto.listingId))
    .where(and(inFeed, eq(listingPhoto.status, 'pronta')))
    .orderBy(listingPhoto.ordem, listingPhoto.id);

  const siteUrl = `https://${org.slug}.${BASE_DOMAIN}`;
  const byListing = Map.groupBy(photos, (photo) => photo.listingId);
  const imoveis: VrsyncInput['imoveis'] = rows.map((row) => ({
    ...row,
    // A coordenada exata só segue adiante no nível exata.
    geom: row.nivelLocalizacao === 'exata' ? row.geom : null,
    // Variante JPEG sem EXIF (o portal não aceita WebP), nunca a original nem a chave do R2.
    fotos: (byListing.get(row.id) ?? []).map(({ id, capa }) => ({
      url: `${siteUrl}/fotos/${id}-1600.jpg`,
      capa,
    })),
  }));
  const { creciNumero: numero, creciUf: uf, creciTipo: tipo } = org;
  const creci = numero && uf && tipo ? formatCreci({ numero, uf, tipo }) : '';
  const anunciante = {
    creci,
    nome: org.nomeVitrine ?? org.nome,
    ...(await readContact(tx, orgId)),
    siteUrl,
  };
  // A mesma regra da vitrine: sem CRECI validado ou fora do ar, nada é anunciado.
  const publishes =
    creci !== '' &&
    org.creciValidadoEm !== null &&
    ['teste', 'ativa', 'inadimplente'].includes(org.statusConta);
  return { anunciante, imoveis, publishes };
}

async function buildFeed(tx: Transaction, orgId: string, geradoEm: Date): Promise<VrsyncFeed> {
  const { anunciante, imoveis, publishes } = await readPortfolio(tx, orgId);
  const feed = buildVrsyncFeed({ anunciante, imoveis: publishes ? imoveis : [], geradoEm });
  if (publishes) return feed;
  return { ...feed, foraDoFeed: imoveis.map(({ id }) => ({ listingId: id, motivo: BLOCKED })) };
}

const ofOrg = (orgId: string) => and(eq(feedExport.orgId, orgId), eq(feedExport.formato, 'vrsync'));

/**
 * O que o portal baixa. Montado a cada pedido, para quem saiu da vitrine sair na hora. `null` =
 * token desconhecido, trocado, ou de outra organização que a do host.
 */
export async function readPublicFeed(
  db: Database,
  token: string,
  { hostOrgId, now = new Date() }: { hostOrgId?: string; now?: Date } = {},
): Promise<VrsyncFeed | null> {
  const orgId = await resolveFeedToken(db, token);
  if (!orgId || (hostOrgId && hostOrgId !== orgId)) return null;
  return withOrg(db, { orgId }, async (tx) => {
    // Confere o token de novo na mesma transação: a troca vale a partir de agora.
    const current = await tx
      .update(feedExport)
      .set({ ultimaGeracao: now })
      .where(and(ofOrg(orgId), eq(feedExport.token, token)))
      .returning({ id: feedExport.id });
    return current.length ? buildFeed(tx, orgId, now) : null;
  });
}

/** O que o painel precisa da sessão: organização, pessoa e transação com RLS. */
export interface FeedMember {
  orgId: string;
  userId: string;
  noBanco: <T>(run: (tx: Transaction) => Promise<T>) => Promise<T>;
}

/** 256 bits aleatórios em base64url: não dá para adivinhar nem enumerar. */
const newToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

/** Sem o token no registro: o log de auditoria não pode virar credencial (RNF-25). */
const audit = (tx: Transaction, { orgId, userId }: FeedMember, acao: string, alvo: string) =>
  tx.insert(auditLog).values({ orgId, atorId: userId, acao, alvo });

async function describeFeed(tx: Transaction, orgId: string, origin: string): Promise<FeedExport> {
  const [row] = await tx.select().from(feedExport).where(ofOrg(orgId));
  if (!row) throw new Error('Feed sem token');
  const { foraDoFeed } = await buildFeed(tx, orgId, new Date());
  return {
    token: row.token,
    url: `${origin}${httpPath('vrsyncFeed').replace('{token}', row.token)}`,
    ultimaGeracao: row.ultimaGeracao?.toISOString() ?? null,
    foraDoFeed,
  };
}

/** `exports.feedToken`: cria na primeira vez; depois, devolve o mesmo. */
export function feedToken(member: FeedMember, origin: string): Promise<FeedExport> {
  const { orgId, noBanco } = member;
  return noBanco(async (tx) => {
    const [created] = await tx
      .insert(feedExport)
      .values({ orgId, token: newToken() })
      .onConflictDoNothing({ target: [feedExport.orgId, feedExport.formato] })
      .returning({ id: feedExport.id });
    if (created) await audit(tx, member, 'feed.criado', created.id);
    return describeFeed(tx, orgId, origin);
  });
}

/** `exports.rotateFeedToken`: a URL antiga deixa de responder na hora. */
export function rotateFeedToken(member: FeedMember, origin: string): Promise<FeedExport> {
  const { orgId, noBanco } = member;
  return noBanco(async (tx) => {
    const token = newToken();
    const [row] = await tx
      .insert(feedExport)
      .values({ orgId, token })
      .onConflictDoUpdate({
        target: [feedExport.orgId, feedExport.formato],
        set: { token, ultimaGeracao: null },
      })
      .returning({ id: feedExport.id });
    await audit(tx, member, 'feed.token_trocado', row!.id);
    return describeFeed(tx, orgId, origin);
  });
}
