// Localização pública por nível (E02-04, D3, RF-33, RF-53, RNF-20).
import {
  APPROXIMATE_RADIUS_M,
  hasHouseNumber,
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
/** Menor afastamento do ponto publicado no nível "rua". */
const STREET_MIN_M = 60;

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
  // Segredo, organizações e coordenadas fixos: o mesmo ponto publicado em toda execução.
  await owner.pool.query(`UPDATE app.sal_localizacao SET sal = sha256('teste')`);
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
  await owner.db.insert(schema.streetSegment).values([
    street('perto', 'Rua das Figueiras', STREET),
    street('longe', 'Rua Distante', 'LINESTRING(-46.5320 -23.6650, -46.5280 -23.6650)'),
    // Quadra curta (40 m) e a quadra seguinte da mesma rua, 100 m a leste.
    street('curta-1', 'Rua Curta', 'LINESTRING(-46.5002 -23.7000, -46.4998 -23.7000)'),
    street('curta-2', 'Rua Curta', 'LINESTRING(-46.4992 -23.7000, -46.4988 -23.7000)'),
    street('vizinha', 'Rua Vizinha', 'LINESTRING(-46.5002 -23.7008, -46.4998 -23.7008)'),
    // Rua sem saída, de 40 m, sem continuação.
    street('beco', 'Beco', 'LINESTRING(-46.4802 -23.7000, -46.4798 -23.7000)'),
    street('comprida', 'Rua Comprida', 'LINESTRING(-46.4620 -23.7000, -46.4580 -23.7000)'),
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
      // Ids aleatórios e datas podem conter os mesmos dígitos por acaso, e um ponto deslocado pode
      // repetir a latitude exata em 6 casas (rumo leste ou oeste): os ids são conferidos por
      // igualdade e o ponto, pela distância em metros. Todo o resto é procurado como texto.
      const { id, responsavelId, geomPublica, publicadoEm, atualizadoEm, ...rest } =
        (await publicRow(codigo))!;
      expect([id, responsavelId]).toEqual([ids[codigo], a.userId]);
      expect([publicadoEm, atualizadoEm].every((value) => value instanceof Date)).toBe(true);
      const minimum = codigo === 'RUA' ? STREET_MIN_M : 150;
      expect(await meters(EXACT, geomPublica), codigo).toBeGreaterThanOrEqual(minimum);
      const text = JSON.stringify(rest);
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

  it('espalha locais diferentes sempre dentro do anel, em todas as direções', async () => {
    // 300 locais a cerca de 200 m uns dos outros: cada um tem o próprio deslocamento.
    await owner.pool.query(
      `INSERT INTO listing (org_id, responsavel_id, codigo, geom)
       SELECT $1, $2, 'MASSA' || n,
         ST_SetSRID(ST_MakePoint(-46.40 + (n % 20) * 0.002, -23.80 + (n / 20) * 0.002), 4326)
       FROM generate_series(0, 299) n`,
      [b.orgId, b.userId],
    );
    const { rows } = await owner.pool.query<Record<string, number>>(
      `SELECT min(ST_Distance(geom::geography, geom_publica::geography)) AS min,
         max(ST_Distance(geom::geography, geom_publica::geography)) AS max,
         count(DISTINCT round(degrees(ST_Azimuth(geom::geography, geom_publica::geography))))::int AS rumos,
         count(DISTINCT floor(degrees(ST_Azimuth(geom::geography, geom_publica::geography)) / 90))::int AS quadrantes
       FROM listing WHERE codigo LIKE 'MASSA%'`,
    );
    const { min, max, rumos, quadrantes } = rows[0]!;
    expect(min).toBeGreaterThanOrEqual(150);
    expect(max).toBeLessThanOrEqual(400);
    expect(max! - min!).toBeGreaterThan(150);
    expect(rumos).toBeGreaterThan(150);
    expect(quadrantes).toBe(4);
  });

  it('o deslocamento depende de um segredo que nenhum papel lê', async () => {
    const attempts = [
      'SELECT sal FROM app.sal_localizacao',
      'SELECT geom FROM app.ancora_localizacao',
      `SELECT app.deslocar_ponto('x', ST_SetSRID(ST_MakePoint(0, 0), 4326), NULL)`,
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
    // Os pontos gravados daqui em diante usam o segredo fixo, e tudo é recalculado com ele.
    await owner.pool.query(`UPDATE app.sal_localizacao SET sal = sha256('teste')`);
    await owner.pool.query('UPDATE listing SET geom_publica = NULL');
    expect(await publicPoint('APROX')).toEqual(before);
  });

  it('rua: nunca quase em frente; usa outro ponto da mesma rua ou desloca', async () => {
    const published = async (codigo: string, geom: { lon: number; lat: number }) => {
      await addListing(codigo, { nivelLocalizacao: 'rua', geom });
      const point = await publicPoint(codigo);
      return { point, distance: await meters(geom, point) };
    };
    // Em frente ao meio de uma quadra curta: vai para o meio da quadra seguinte da mesma rua.
    const short = await published('CURTA', { lon: -46.5, lat: -23.69985 });
    expect(await meters(short.point, { lon: -46.499, lat: -23.7 })).toBeLessThan(1);
    // Em frente ao meio de uma rua comprida: um quarto dela.
    const long = await published('COMPRIDA', { lon: -46.46, lat: -23.69985 });
    expect(Math.abs(Math.abs(long.point.lon + 46.46) - 0.001)).toBeLessThan(0.00001);
    expect(long.point.lat).toBeCloseTo(-23.7, 5);
    // Rua curta sem alternativa: deslocamento.
    const alley = await published('BECO', { lon: -46.48, lat: -23.69985 });
    expect(alley.distance).toBeGreaterThanOrEqual(150);
    expect(alley.distance).toBeLessThanOrEqual(400);
    for (const { distance } of [short, long]) expect(distance).toBeGreaterThanOrEqual(STREET_MIN_M);
  });

  it('rua: em volta de uma quadra curta, o ponto fica sempre a 60 m ou mais', async () => {
    await owner.pool.query(
      `INSERT INTO listing (org_id, responsavel_id, codigo, nivel_localizacao, geom)
       SELECT $1, $2, 'QUADRA' || x || 'Y' || y, 'rua',
         ST_SetSRID(ST_MakePoint(-46.5008 + x * 0.0001, -23.7006 + y * 0.0001), 4326)
       FROM generate_series(0, 20) x, generate_series(0, 12) y`,
      [b.orgId, b.userId],
    );
    const { rows } = await owner.pool.query<{ min: number; total: number }>(
      `SELECT min(ST_Distance(geom::geography, geom_publica::geography)) AS min, count(*)::int AS total
       FROM listing WHERE codigo LIKE 'QUADRA%'`,
    );
    expect(rows[0]!.total).toBe(273);
    expect(rows[0]!.min).toBeGreaterThanOrEqual(STREET_MIN_M);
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

describe('mesmo local, mesmo deslocamento (a média não revela o ponto)', () => {
  const SPOT = { lon: -46.7, lat: -23.5 };
  /** Metros ao norte e a leste do local, aproximadamente. */
  const near = (north: number, east = 0) => ({
    lon: SPOT.lon + east / 102_090,
    lat: SPOT.lat + north / 110_760,
  });
  /** Sem o prédio padrão das outras provas: aqui o que agrupa é a distância. */
  const addAt = (
    codigo: string,
    geom: { lon: number; lat: number },
    values: Partial<typeof listing.$inferInsert> = {},
    org = a,
  ) => addListing(codigo, { geom, buildingRef: null, ...values }, org);
  /** Vetor do deslocamento: do ponto exato ao publicado. */
  async function offset(codigo: string) {
    const { rows } = await owner.pool.query<{ metros: number; rumo: number }>(
      `SELECT ST_Distance(geom::geography, geom_publica::geography) AS metros,
         degrees(ST_Azimuth(geom::geography, geom_publica::geography)) AS rumo
       FROM listing WHERE id = $1`,
      [ids[codigo]],
    );
    return rows[0]!;
  }
  async function expectSame(codigo: string, reference: string) {
    const [got, want] = [await offset(codigo), await offset(reference)];
    expect(Math.abs(got.metros - want.metros), codigo).toBeLessThan(0.5);
    expect(Math.abs(got.rumo - want.rumo), codigo).toBeLessThan(0.1);
  }
  const differ = async (codigo: string, reference: string) => {
    const [got, want] = [await offset(codigo), await offset(reference)];
    return Math.abs(got.metros - want.metros) > 0.5 || Math.abs(got.rumo - want.rumo) > 0.1;
  };

  it('imóveis no mesmo ponto publicam o mesmo ponto', async () => {
    await addAt('UNID1', SPOT);
    await addAt('UNID2', SPOT);
    expect(await publicPoint('UNID2')).toEqual(await publicPoint('UNID1'));
    const { metros } = await offset('UNID1');
    expect(metros).toBeGreaterThanOrEqual(150);
    expect(metros).toBeLessThanOrEqual(400);
  });

  it('pontos quase iguais, em qualquer direção, dividem o deslocamento', async () => {
    const pins = [near(1), near(-25), near(40, 30), near(0, -75), near(75)];
    for (const [i, geom] of pins.entries()) {
      await addAt(`PERTO${i}`, geom);
      await expectSame(`PERTO${i}`, 'UNID1');
    }
  });

  it('o mesmo prédio divide o deslocamento mesmo com pinos afastados', async () => {
    await addAt('TORRE1', near(1000), { buildingRef: 'predio-9' });
    await addAt('TORRE2', near(1150), { buildingRef: 'predio-9' });
    await addAt('SOLTO', near(1150, 150));
    await expectSame('TORRE2', 'TORRE1');
    expect(await differ('SOLTO', 'TORRE1')).toBe(true);
    // Identificador repetido a quilômetros não junta nada.
    await addAt('LONGE', near(5000), { buildingRef: 'predio-9' });
    expect(await differ('LONGE', 'TORRE1')).toBe(true);
  });

  it('recalcular não muda ponto nenhum, mesmo depois de surgirem âncoras vizinhas', async () => {
    // MEIO está a 70 m da primeira âncora e a 20 m de uma criada depois (a de DEPOIS).
    await addAt('MEIO', near(-70));
    await addAt('DEPOIS', near(-90));
    expect(await differ('DEPOIS', 'UNID1')).toBe(true);
    const snapshot = async () => {
      const { rows } = await owner.pool.query<{ id: string; p: string | null }>(
        'SELECT id, ST_AsText(geom_publica) AS p FROM listing ORDER BY id',
      );
      return rows;
    };
    const before = await snapshot();
    await owner.pool.query('UPDATE listing SET geom_publica = NULL');
    expect(await snapshot()).toEqual(before);
    await expectSame('MEIO', 'UNID1');
  });

  it('outra organização no mesmo ponto não revela o deslocamento desta', async () => {
    await addAt('ALHEIO', SPOT, {}, b);
    expect(await publicPoint('ALHEIO')).not.toEqual(await publicPoint('UNID1'));
  });

  it('gravações simultâneas num local novo criam uma âncora só', async () => {
    const geom = near(-3000);
    const codes = ['SIMUL1', 'SIMUL2', 'SIMUL3'];
    await Promise.all(codes.map((codigo) => addAt(codigo, geom)));
    await expectSame('SIMUL2', 'SIMUL1');
    await expectSame('SIMUL3', 'SIMUL1');
    const { rows } = await owner.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM app.ancora_localizacao
       WHERE ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, 5)`,
      [geom.lon, geom.lat],
    );
    expect(rows[0]!.n).toBe(1);
  });
});

describe('rua publicada sem número', () => {
  it.each([
    ['Av. Brasil 1500', 'Av. Brasil'],
    ['Av. Brasil, 1500', 'Av. Brasil'],
    ['Rua Laura nº 120', 'Rua Laura'],
    ['Rua Laura 120A', 'Rua Laura'],
    ['Rua Laura 12 fundos', 'Rua Laura'],
    ['Rua Laura - 120', 'Rua Laura'],
    ['Rua Laura (120)', 'Rua Laura'],
    ['Rua Laura 120 - Centro', 'Rua Laura'],
    ['Rua Laura 120 Centro', 'Rua Laura'],
    ['Rua Laura casa 2', 'Rua Laura'],
    ['Rua das Figueiras 9137 apto 4242', 'Rua das Figueiras'],
    ['Alameda São Caetano 1.200', 'Alameda São Caetano'],
    ['Rua A 120', 'Rua A'],
    ['Rua 7 120', 'Rua 7'],
    ['Rua 7 de Setembro 450', 'Rua 7 de Setembro'],
    ['Rodovia SP-122 1500', 'Rodovia SP-122'],
    ['Rodovia BR 116 2000', 'Rodovia BR 116'],
    ['Rodovia Anchieta km 23,5', 'Rodovia Anchieta'],
    ['Rodovia dos Imigrantes km 20', 'Rodovia dos Imigrantes'],
    ['1500', null],
    ['Rua 7 de Setembro', 'Rua 7 de Setembro'],
    ['Rua 25 de Março', 'Rua 25 de Março'],
    ['25 de Março', '25 de Março'],
    ['Avenida 9 de Julho', 'Avenida 9 de Julho'],
    ['Rua 1º de Maio', 'Rua 1º de Maio'],
    ['Rua 14 Bis', 'Rua 14 Bis'],
    ['Praça dos 3 Poderes', 'Praça dos 3 Poderes'],
    ['Rua 3', 'Rua 3'],
    ['Rua 1500', 'Rua 1500'],
    ['Rua Projetada 5', 'Rua Projetada 5'],
    ['Quadra 104', 'Quadra 104'],
    ['Rodovia SP-122', 'Rodovia SP-122'],
    ['Rodovia SP 122', 'Rodovia SP 122'],
    ['Rodovia BR 116', 'Rodovia BR 116'],
    ['Rua Coronel Fernando Prestes', 'Rua Coronel Fernando Prestes'],
  ])('%s → %s', async (typed, expected) => {
    const { rows } = await owner.pool.query<{ rua: string | null }>(
      'SELECT app.rua_sem_numero($1) AS rua',
      [typed],
    );
    expect(rows[0]!.rua).toBe(expected);
    // O que sai sempre passa no contrato público.
    expect(hasHouseNumber(rows[0]!.rua ?? '')).toBe(false);
  });

  it('a view aplica a regra', async () => {
    await addListing('SEMVIRGULA', { nivelLocalizacao: 'exata', rua: 'Av. Brasil 1500' });
    expect((await publicRow('SEMVIRGULA'))!.rua).toBe('Av. Brasil');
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
