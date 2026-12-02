// Localização pública por nível (E02-04, D3, RF-33, RF-53, RNF-20).
import {
  APPROXIMATE_RADIUS_M,
  PublicLocation,
  ufFromCodigoIbge,
} from '@imobiliary/shared/contracts';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unlockedLocation, withOrg, withPublicHost, type Transaction } from '../src';
import * as schema from '../src/schema';
import { connectAs, createTestDatabase, type TestDatabase } from '../src/testing';
import { seedOrg, type SeededOrg } from './fixtures';

const { listing, listingPublic } = schema;

// Coordenada com muitas casas, para procurar o valor exato em qualquer resposta.
const EXACT = { lon: -46.531234, lat: -23.663456 };
const SECRET = { numero: '9137', complemento: 'apto 4242', cep: '09015777' };
/** Rua a uns 60 m ao norte, de leste a oeste; o meio fica em lon -46.5300. */
const STREET = 'LINESTRING(-46.5320 -23.6629, -46.5280 -23.6629)';
const MIDDLE = { lon: -46.53, lat: -23.6629 };

let owner: TestDatabase;
let app: Awaited<ReturnType<typeof connectAs>>;
let a: SeededOrg;
let b: SeededOrg;
const ids: Record<string, string> = {};

async function addListing(
  codigo: string,
  values: Partial<typeof listing.$inferInsert> = {},
  org = a,
) {
  const [row] = await owner.db
    .insert(listing)
    .values({
      orgId: org.orgId,
      responsavelId: org.userId,
      codigo,
      status: 'publicado',
      finalidade: 'venda',
      tipo: 'apartamento',
      titulo: 'Apartamento de teste',
      preco: 500000,
      condominio: 600,
      iptuAnual: 1200,
      rua: 'Rua das Figueiras',
      bairro: 'Jardim',
      cidade: 'Santo André',
      codigoIbge: '3547809',
      buildingRef: 'predio-overture-77',
      geom: EXACT,
      publicadoEm: new Date(),
      ...SECRET,
      ...values,
    })
    .returning();
  ids[codigo] = row!.id;
  return row!;
}

beforeAll(async () => {
  owner = await createTestDatabase();
  app = await connectAs(owner.url, 'app');
  a = await seedOrg(owner.db, 'a');
  b = await seedOrg(owner.db, 'b');
  const street = (id: string, nome: string, geom: string) => ({
    id,
    nome,
    classe: 'residential',
    geom: `SRID=4326;${geom}`,
    codigoIbge: '3547809',
    versao: '1',
  });
  await owner.db
    .insert(schema.streetSegment)
    .values([
      street('perto', 'Rua das Figueiras', STREET),
      street('longe', 'Rua Distante', 'LINESTRING(-46.5320 -23.6650, -46.5280 -23.6650)'),
    ]);
  await addListing('APROX');
  await addListing('RUA', { nivelLocalizacao: 'rua', rua: 'Rua das Figueiras, 9137' });
  await addListing('EXATA', { nivelLocalizacao: 'exata' });
  await addListing('VENDIDO', { status: 'vendido', vendidoEm: new Date() });
});
afterAll(async () => {
  await app?.close();
  await owner?.drop();
});

const HOST = 'org-a.imobiliary.com.br';
const asVisitor = <T>(run: (tx: Transaction) => Promise<T>) =>
  withPublicHost(app.db, HOST, run) as Promise<T>;
const publicRows = () => asVisitor((tx) => tx.select().from(listingPublic));
const publicRow = async (codigo: string) =>
  (await publicRows()).find((row) => row.id === ids[codigo]);
const publicPoint = async (codigo: string) => {
  const [row] = await owner.db
    .select({ ponto: listing.geomPublica })
    .from(listing)
    .where(eq(listing.id, ids[codigo]!));
  return row!.ponto!;
};
async function meters(p: { lon: number; lat: number }, q: { lon: number; lat: number }) {
  const { rows } = await owner.pool.query<{ m: number }>(
    'SELECT ST_Distance(ST_MakePoint($1, $2)::geography, ST_MakePoint($3, $4)::geography) AS m',
    [p.lon, p.lat, q.lon, q.lat],
  );
  return rows[0]!.m;
}
const update = (codigo: string, values: Partial<typeof listing.$inferInsert>) =>
  withOrg(app.db, { orgId: a.orgId }, (tx) =>
    tx.update(listing).set(values).where(eq(listing.id, ids[codigo]!)),
  );

describe('view pública', () => {
  it('não tem coluna exata nem de endereço', async () => {
    const { rows } = await owner.pool.query<{ c: string; t: string }>(
      `SELECT column_name AS c, udt_name AS t FROM information_schema.columns
       WHERE table_schema = 'vitrine' AND table_name = 'listing_public' ORDER BY ordinal_position`,
    );
    expect(rows.map((r) => r.c).join(' ')).toBe(
      'id responsavel_id codigo slug status finalidade tipo titulo descricao preco condominio ' +
        'iptu_anual area_util area_total quartos suites banheiros vagas andar pavimentos ano ' +
        'aceita_pet mobiliado caracteristicas tour_url bairro cidade codigo_ibge ' +
        'nivel_localizacao rua building_ref geom_publica publicado_em atualizado_em busca',
    );
    expect(rows.filter((r) => r.t === 'geometry').map((r) => r.c)).toEqual(['geom_publica']);
  });

  it('o dono dela passa pelo RLS e não alcança número, complemento nem CEP', async () => {
    const { rows } = await owner.pool.query<{ dono: string; ignora: boolean; le: boolean }>(
      `SELECT r.rolname AS dono, r.rolbypassrls OR r.rolsuper AS ignora,
         has_column_privilege(r.rolname, 'public.listing', 'numero', 'SELECT')
         OR has_column_privilege(r.rolname, 'public.listing', 'complemento', 'SELECT')
         OR has_column_privilege(r.rolname, 'public.listing', 'cep', 'SELECT') AS le
       FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner WHERE c.oid = 'vitrine.listing_public'::regclass`,
    );
    expect(rows).toEqual([{ dono: 'imobiliary_vitrine', ignora: false, le: false }]);
    const bare = await app.pool.query('SELECT * FROM vitrine.listing_public');
    expect(bare.rows).toEqual([]);
  });

  it('nos níveis rua e aproximada, nada da resposta revela o endereço exato', async () => {
    for (const codigo of ['APROX', 'RUA', 'VENDIDO']) {
      const text = JSON.stringify(await publicRow(codigo));
      for (const secret of [
        ...Object.values(SECRET),
        'predio-overture',
        String(EXACT.lon),
        String(EXACT.lat),
      ]) {
        expect(text, `${codigo}: ${secret}`).not.toContain(secret);
      }
    }
    expect(await publicRow('APROX')).toMatchObject({ rua: null, buildingRef: null });
    expect(await publicRow('RUA')).toMatchObject({ rua: 'Rua das Figueiras', buildingRef: null });
    expect(await publicRow('EXATA')).toMatchObject({
      rua: 'Rua das Figueiras',
      buildingRef: 'predio-overture-77',
      geomPublica: EXACT,
    });
  });

  it('monta a localização do contrato em cada nível', async () => {
    for (const codigo of ['APROX', 'RUA', 'EXATA']) {
      const row = (await publicRow(codigo))!;
      const base = {
        nivel: row.nivelLocalizacao,
        ponto: row.geomPublica,
        bairro: row.bairro,
        cidade: row.cidade,
        uf: ufFromCodigoIbge(row.codigoIbge!),
        codigoIbge: row.codigoIbge,
      };
      const extra = {
        exata: { rua: row.rua, buildingRef: row.buildingRef },
        rua: { rua: row.rua },
        aproximada: { raioM: APPROXIMATE_RADIUS_M },
      }[row.nivelLocalizacao];
      expect(PublicLocation.safeParse({ ...base, ...extra }).success, codigo).toBe(true);
    }
  });

  it('vendido mostra selo sem valores e some depois de 30 dias', async () => {
    expect(await publicRow('VENDIDO')).toMatchObject({
      preco: null,
      condominio: null,
      iptuAnual: null,
    });
    await update('VENDIDO', { vendidoEm: new Date(Date.now() - 31 * 86_400_000) });
    expect(await publicRow('VENDIDO')).toBeUndefined();
    await update('VENDIDO', { vendidoEm: new Date() });
  });

  it('esconde rascunho, pausado, lixeira, outra organização e conta sem CRECI ou suspensa', async () => {
    await addListing('RASCUNHO', { status: 'rascunho' });
    await addListing('PAUSADO', { status: 'pausado' });
    await addListing('LIXEIRA', { excluidoEm: new Date() });
    await addListing('SEMPONTO', { geom: null });
    await addListing('DEB', {}, b);
    const visible = (await publicRows()).map((row) => row.codigo).sort();
    expect(visible).toEqual(['APROX', 'EXATA', 'RUA', 'VENDIDO']);
    const org = eq(schema.organization.id, a.orgId);
    for (const values of [{ creciValidadoEm: null }, { statusConta: 'suspensa' as const }]) {
      await owner.db.update(schema.organization).set(values).where(org);
      expect(await publicRows()).toEqual([]);
      await owner.db
        .update(schema.organization)
        .set({ creciValidadoEm: new Date(), statusConta: 'ativa' })
        .where(org);
    }
  });

  it('só entrega fotos prontas de imóveis visíveis', async () => {
    const photo = (codigo: string, status: 'pronta' | 'enviando') => ({
      orgId: a.orgId,
      listingId: ids[codigo]!,
      r2Key: `${codigo}-${status}`,
      status,
    });
    await owner.db
      .insert(schema.listingPhoto)
      .values([photo('APROX', 'pronta'), photo('APROX', 'enviando'), photo('RASCUNHO', 'pronta')]);
    const keys = await asVisitor((tx) =>
      tx.select({ key: schema.listingPhoto.r2Key }).from(schema.listingPhoto),
    );
    expect(keys).toEqual([{ key: 'APROX-pronta' }]);
  });
});

describe('ponto publicado', () => {
  it('aproximada: a mesma geom_publica em execuções repetidas, a 150–400 m', async () => {
    const first = await publicPoint('APROX');
    await update('APROX', { geom: EXACT });
    await update('APROX', { nivelLocalizacao: 'exata' });
    expect(await publicPoint('APROX')).toEqual(EXACT);
    await update('APROX', { nivelLocalizacao: 'aproximada' });
    // Tentar gravar o ponto exato como público não tem efeito.
    await update('APROX', { geomPublica: EXACT });
    expect(await publicPoint('APROX')).toEqual(first);
    expect((await publicRow('APROX'))!.geomPublica).toEqual(first);
  });

  it('espalha os imóveis do mesmo endereço sempre dentro do anel', async () => {
    await owner.pool.query(
      `INSERT INTO listing (org_id, responsavel_id, codigo, geom)
       SELECT $1, $2, 'MASSA' || n, ST_SetSRID(ST_MakePoint($3, $4), 4326) FROM generate_series(1, 300) n`,
      [b.orgId, b.userId, EXACT.lon, EXACT.lat],
    );
    const { rows } = await owner.pool.query<Record<string, number>>(
      `SELECT min(ST_Distance(geom::geography, geom_publica::geography)) AS min,
         max(ST_Distance(geom::geography, geom_publica::geography)) AS max,
         count(DISTINCT ST_AsText(geom_publica))::int AS pontos,
         count(DISTINCT floor(degrees(ST_Azimuth(geom::geography, geom_publica::geography)) / 90))::int AS quadrantes
       FROM listing WHERE codigo LIKE 'MASSA%'`,
    );
    const { min, max, pontos, quadrantes } = rows[0]!;
    expect(min).toBeGreaterThanOrEqual(150);
    expect(max).toBeLessThanOrEqual(400);
    expect(max! - min!).toBeGreaterThan(150);
    expect([pontos, quadrantes]).toEqual([300, 4]);
  });

  it('o deslocamento depende de um segredo que nenhum papel lê', async () => {
    const attempts = [
      'SELECT sal FROM app.sal_localizacao',
      `SELECT app.deslocar_ponto('x', ST_SetSRID(ST_MakePoint(0, 0), 4326))`,
    ];
    for (const text of attempts) {
      await expect(app.pool.query(text)).rejects.toMatchObject({ code: '42501' });
      await expect(asVisitor((tx) => tx.execute(sql.raw(text)))).rejects.toMatchObject({
        cause: { code: '42501' },
      });
    }
    // Outro segredo, outro ponto: o id sozinho não basta para desfazer a conta.
    const before = await publicPoint('APROX');
    await owner.pool.query(`UPDATE app.sal_localizacao SET sal = sha256('outro')`);
    await update('APROX', { geom: EXACT });
    expect(await publicPoint('APROX')).not.toEqual(before);
  });

  it('rua: o meio do trecho mais próximo; sem rua por perto, desloca', async () => {
    expect(await publicPoint('RUA')).toEqual(MIDDLE);
    const away = { lon: -46.6, lat: -23.7 };
    await update('RUA', { geom: away });
    const fallback = await publicPoint('RUA');
    const distance = await meters(away, fallback);
    expect(distance).toBeGreaterThanOrEqual(150);
    expect(distance).toBeLessThanOrEqual(400);
    await update('RUA', { geom: EXACT });
    expect(await publicPoint('RUA')).toEqual(MIDDLE);
  });

  it('sem coordenada não há ponto publicado', async () => {
    const row = await addListing('VAZIO', { geom: null, geomPublica: EXACT });
    expect(row.geomPublica).toBeNull();
  });
});

describe('desbloqueio (RF-53)', () => {
  const unlock = (codigo: string, session: string) =>
    asVisitor((tx) => unlockedLocation(tx, ids[codigo]!, session));
  const register = (codigo: string, session: string) =>
    withOrg(app.db, { orgId: a.orgId }, async (tx) => {
      const ref = { orgId: a.orgId, listingId: ids[codigo]! };
      const [lead] = await tx
        .insert(schema.lead)
        .values({ ...ref, origem: 'localizacao' })
        .returning();
      await tx
        .insert(schema.locationUnlock)
        .values({ ...ref, leadId: lead!.id, sessaoHash: session });
    });

  it('falha sem registro e libera só o imóvel e a sessão registrados', async () => {
    expect(await unlock('APROX', 'visitante-1')).toBeNull();
    await register('APROX', 'visitante-1');
    expect(await unlock('APROX', 'visitante-1')).toEqual(EXACT);
    expect(
      await withOrg(app.db, { orgId: a.orgId }, (tx) =>
        unlockedLocation(tx, ids.APROX!, 'visitante-1'),
      ),
    ).toEqual(EXACT);
    expect(await unlock('APROX', 'visitante-2')).toBeNull();
    expect(await unlock('RUA', 'visitante-1')).toBeNull();
    expect(await unlock('APROX', '')).toBeNull();
  });

  it('não vale a partir de outra organização, sem contexto ou com o imóvel vendido', async () => {
    const other = await withPublicHost(app.db, 'org-b.imobiliary.com.br', (tx) =>
      unlockedLocation(tx, ids.APROX!, 'visitante-1'),
    );
    expect(other).toBeNull();
    const bare = await app.pool.query('SELECT * FROM vitrine.localizacao_desbloqueada($1, $2)', [
      ids.APROX,
      'visitante-1',
    ]);
    expect(bare.rows).toEqual([]);
    await register('VENDIDO', 'visitante-1');
    expect(await unlock('VENDIDO', 'visitante-1')).toBeNull();
    await update('APROX', { status: 'pausado' });
    expect(await unlock('APROX', 'visitante-1')).toBeNull();
    await update('APROX', { status: 'publicado' });
  });
});
