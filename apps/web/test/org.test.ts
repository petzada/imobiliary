// Organizações, papéis e o padrão das server functions (E09-02) sobre um banco temporário, com
// os logins dos papéis (`auth` e `app`): o RLS vale. O mesmo no Worker: org-server-fns.test.ts.
import {
  invitation,
  listing,
  membership,
  organization,
  session,
  supportGrant,
  user,
} from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { lerSessao } from '../src/server/auth/sessao';
import {
  comoMembro,
  comoUsuario,
  exigirMembro,
  exigirPlataforma,
  type Ambiente,
} from '../src/server/org/acesso';
import { contextoDoPainel, criarOrganizacao, trocarOrganizacao } from '../src/server/org/contas';
import { detalharOrganizacao } from '../src/server/org/detalhe';
import { slugificar, verificarSlug } from '../src/server/org/slug';
import { contaLogada, montarAuth, type Navegador } from './auth-apoio';

// Banco remoto e scrypt: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });
vi.spyOn(console, 'info').mockImplementation(() => undefined);

let database: TestDatabase;
let loginAuth: Awaited<ReturnType<typeof connectAs>>;
let loginApp: Awaited<ReturnType<typeof connectAs>>;
let ambiente: ReturnType<typeof montarAuth>;
beforeAll(async () => {
  database = await createTestDatabase();
  [loginAuth, loginApp] = await Promise.all([
    connectAs(database.url, 'auth'),
    connectAs(database.url, 'app'),
  ]);
  ambiente = montarAuth(loginAuth.db);
});
afterAll(async () => {
  await Promise.all([loginAuth?.close(), loginApp?.close()]);
  await database?.drop();
});

type Pessoa = Awaited<ReturnType<typeof contaLogada>>;

/** O que o Worker monta por requisição (`servidor.ts`). */
const de = (nav: Navegador) => ({
  auth: ambiente.auth,
  authDb: loginAuth.db,
  db: loginApp.db,
  headers: nav.headers(),
});

const criar = (pessoa: Pessoa, tipo: 'autonomo' | 'imobiliaria', nome: string) =>
  criarOrganizacao(de(pessoa.nav), { tipo, nome, creciNumero: '12345', creciUf: 'SP' });

const selecionada = async (pessoa: Pessoa) =>
  (await lerSessao(ambiente.auth, pessoa.nav.headers()))!.organizacaoId;

const orgGet = (amb: Ambiente) =>
  comoMembro(amb, 'org.get', {}, (contexto) => detalharOrganizacao(contexto));

/** Consulta sem filtro de organização, como uma server function de outro domínio faria. */
const imoveisVisiveis = async (amb: Ambiente) => {
  const { noBanco } = await exigirMembro(amb);
  const linhas = await noBanco((tx) => tx.select({ codigo: listing.codigo }).from(listing));
  return linhas.map((l) => l.codigo).sort();
};

const falha = (code: string) => ({ body: { code } });

describe('criar organização', () => {
  let marina: Pessoa;
  beforeAll(async () => {
    marina = await contaLogada(ambiente, 'marina@exemplo.test');
  });

  it('nasce em validação, com quem criou como dono e já selecionada', async () => {
    expect(await selecionada(marina)).toBeNull();
    const { orgId } = await criar(marina, 'autonomo', 'Marina Tolêdo');
    const [org] = await database.db.select().from(organization).where(eq(organization.id, orgId));
    expect(org).toMatchObject({
      tipo: 'autonomo',
      slug: 'marina-toledo',
      nomeVitrine: 'Marina Tolêdo',
      creciTipo: 'F',
      creciValidadoEm: null,
      statusConta: 'em_validacao',
    });
    const vinculos = await database.db.select().from(membership).where(eq(membership.orgId, orgId));
    expect(vinculos).toMatchObject([{ userId: marina.userId, papel: 'owner', ativo: true }]);
    expect(await selecionada(marina)).toBe(orgId);
  });

  it('dá uma conta de cada tipo, mesmo com dois pedidos ao mesmo tempo', async () => {
    const pedidos = await Promise.allSettled([
      criar(marina, 'imobiliaria', 'Toledo Imóveis'),
      criar(marina, 'imobiliaria', 'Toledo Imóveis'),
    ]);
    expect(pedidos.map((p) => p.status).sort()).toEqual(['fulfilled', 'rejected']);
    await expect(criar(marina, 'autonomo', 'Outra')).rejects.toMatchObject(falha('conflito'));
    const dela = await database.db
      .select()
      .from(membership)
      .where(eq(membership.userId, marina.userId));
    expect(dela).toHaveLength(2);
  });

  it('endereço repetido ou reservado ganha outro', async () => {
    const outra = await contaLogada(ambiente, 'xara@exemplo.test');
    const slugDe = async (id: string) =>
      (await database.db.select().from(organization).where(eq(organization.id, id)))[0]!.slug;
    expect(await slugDe((await criar(outra, 'autonomo', 'Marina Toledo')).orgId)).toBe(
      'marina-toledo-imoveis',
    );
    expect(await slugDe((await criar(outra, 'imobiliaria', 'Painel')).orgId)).toBe(
      'painel-imoveis',
    );
    expect(slugificar('  Zé & Cia. — 24h  ')).toBe('ze-cia-24h');
    expect(slugificar('!!')).toBe('imoveis');
    expect(slugificar('Lu')).toBe('imoveis-lu');
  });

  it('recusa sem sessão, com campo a mais ou CRECI inválido', async () => {
    const anonimo = { ...de(marina.nav), headers: new Headers() };
    await expect(criarOrganizacao(anonimo, {})).rejects.toMatchObject(falha('nao_autenticado'));
    const base = { tipo: 'autonomo', nome: 'Nome', creciNumero: '1', creciUf: 'SP' };
    for (const dados of [
      { ...base, statusConta: 'ativa' },
      { ...base, creciNumero: '12a' },
      { ...base, creciUf: 'XX' },
    ]) {
      await expect(criarOrganizacao(de(marina.nav), dados)).rejects.toMatchObject(
        falha('validacao'),
      );
    }
  });
});

describe('quem está em duas organizações', () => {
  /** Ana é dona da conta autônoma e corretora na imobiliária do Bruno; Carla é de fora. */
  let ana: Pessoa;
  let bruno: Pessoa;
  let carla: Pessoa;
  let daAna: string;
  let doBruno: string;
  let daCarla: string;

  const vinculoDaAna = (patch: Partial<typeof membership.$inferInsert>) =>
    database.db
      .update(membership)
      .set(patch)
      .where(and(eq(membership.orgId, doBruno), eq(membership.userId, ana.userId)));

  beforeAll(async () => {
    [ana, bruno, carla] = [
      await contaLogada(ambiente, 'ana@exemplo.test'),
      await contaLogada(ambiente, 'bruno@exemplo.test'),
      await contaLogada(ambiente, 'carla@exemplo.test'),
    ];
    daAna = (await criar(ana, 'autonomo', 'Ana Corretora')).orgId;
    doBruno = (await criar(bruno, 'imobiliaria', 'Bruno Imóveis')).orgId;
    daCarla = (await criar(carla, 'autonomo', 'Carla Corretora')).orgId;
    // Convite é da E12-01: aqui o vínculo entra direto.
    await database.db
      .insert(membership)
      .values({ orgId: doBruno, userId: ana.userId, papel: 'corretor' });
    await database.db.insert(listing).values([
      { orgId: daAna, responsavelId: ana.userId, codigo: 'ANA1' },
      { orgId: doBruno, responsavelId: bruno.userId, codigo: 'BRU1' },
      { orgId: doBruno, responsavelId: ana.userId, codigo: 'BRU2' },
      { orgId: daCarla, responsavelId: carla.userId, codigo: 'CAR1' },
    ]);
    const expiraEm = new Date(Date.now() + 3_600_000);
    await database.db
      .insert(invitation)
      .values({ orgId: doBruno, email: 'novo@exemplo.test', convidadoPor: bruno.userId, expiraEm });
    await database.db
      .insert(supportGrant)
      .values({ orgId: doBruno, concedidoPor: bruno.userId, expiraEm });
  });

  it('vê só os dados da selecionada, e a troca vale na hora', async () => {
    expect(await selecionada(ana)).toBe(daAna);
    const antes = await orgGet(de(ana.nav));
    expect(antes.organizacao).toMatchObject({ id: daAna, nome: 'Ana Corretora' });
    expect(antes.membros.map((m) => m.email)).toEqual([ana.email]);
    expect(await imoveisVisiveis(de(ana.nav))).toEqual(['ANA1']);

    await trocarOrganizacao(de(ana.nav), { orgId: doBruno });
    const depois = await orgGet(de(ana.nav));
    expect(depois.organizacao.id).toBe(doBruno);
    expect(depois.membros.map((m) => m.email).sort()).toEqual([ana.email, bruno.email]);
    expect(await imoveisVisiveis(de(ana.nav))).toEqual(['BRU1', 'BRU2']);
  });

  it('não alcança outra organização nem pedindo pelo id', async () => {
    const { noBanco } = await exigirMembro(de(ana.nav));
    const alheios = await noBanco((tx) =>
      tx.update(listing).set({ titulo: 'invadido' }).where(eq(listing.orgId, daCarla)).returning(),
    );
    expect(alheios).toEqual([]);
    await expect(
      noBanco((tx) =>
        tx.insert(listing).values({ orgId: daCarla, responsavelId: ana.userId, codigo: 'X1' }),
      ),
    ).rejects.toThrow();

    const atual = await selecionada(ana);
    await expect(trocarOrganizacao(de(ana.nav), { orgId: daCarla })).rejects.toMatchObject(
      falha('sem_permissao'),
    );
    expect(await selecionada(ana)).toBe(atual);
    await expect(
      comoMembro(de(ana.nav), 'org.get', { orgId: daCarla }, detalharOrganizacao),
    ).rejects.toMatchObject(falha('validacao'));
  });

  it('seleção adulterada não abre nada', async () => {
    const { session: gravada } = (await ana.nav.sessao()) as { session: { id: string } };
    const antes = await selecionada(ana);
    const forcar = (activeOrganizationId: string | null) =>
      database.db.update(session).set({ activeOrganizationId }).where(eq(session.id, gravada.id));
    await forcar(daCarla);
    await expect(orgGet(de(ana.nav))).rejects.toMatchObject(falha('sem_permissao'));
    await forcar(null);
    await expect(orgGet(de(ana.nav))).rejects.toMatchObject(falha('sem_permissao'));
    await forcar(antes);
  });

  it('o papel vem do contrato: corretor não passa em função de gestor', async () => {
    const encerrar = (amb: Ambiente) =>
      comoMembro(amb, 'org.revokeSupportAccess', {}, () => Promise.resolve({ ok: true }));

    await trocarOrganizacao(de(ana.nav), { orgId: doBruno });
    await expect(encerrar(de(ana.nav))).rejects.toMatchObject(falha('sem_permissao'));
    const comoCorretora = await orgGet(de(ana.nav));
    expect(comoCorretora).toMatchObject({ convites: [], suporte: null });

    const comoDono = await orgGet(de(bruno.nav));
    expect(comoDono.convites).toMatchObject([{ email: 'novo@exemplo.test', status: 'pending' }]);
    expect(comoDono.suporte).toMatchObject({ revogadoEm: null });
    expect(await encerrar(de(bruno.nav))).toEqual({ ok: true });

    await vinculoDaAna({ papel: 'admin' });
    expect(await encerrar(de(ana.nav))).toEqual({ ok: true });
    await vinculoDaAna({ papel: 'corretor' });
  });

  it('vínculo desativado ou papel de assistente fecha a organização na hora', async () => {
    await trocarOrganizacao(de(ana.nav), { orgId: doBruno });
    const aberto = await exigirMembro(de(ana.nav));

    for (const patch of [{ ativo: false }, { ativo: true, papel: 'assistente' as const }]) {
      await vinculoDaAna(patch);
      // O contexto já montado também para: o vínculo é conferido em cada transação.
      await expect(aberto.noBanco(() => Promise.resolve(1))).rejects.toMatchObject(
        falha('sem_permissao'),
      );
      await expect(orgGet(de(ana.nav))).rejects.toMatchObject(falha('sem_permissao'));
      await expect(trocarOrganizacao(de(ana.nav), { orgId: doBruno })).rejects.toMatchObject(
        falha('sem_permissao'),
      );
      // A server function não troca sozinha; abrir uma página escolhe outra e mostra qual.
      expect(await selecionada(ana)).toBe(doBruno);
    }

    const painel = await contextoDoPainel(de(ana.nav));
    expect(painel).toMatchObject({ atual: { id: daAna } });
    expect(painel!.organizacoes.map((o) => o.id)).toEqual([daAna]);
    expect(await selecionada(ana)).toBe(daAna);
    await vinculoDaAna({ ativo: true, papel: 'corretor' });
  });

  it('sessão nova já nasce numa organização da pessoa', async () => {
    await ana.nav.pedir('/sign-out', {});
    await ana.nav.entrar(ana.email, ana.senha);
    expect(await selecionada(ana)).toBe(daAna);
    const painel = await contextoDoPainel(de(ana.nav));
    expect(painel!.organizacoes).toMatchObject([
      { id: daAna, papel: 'owner', tipo: 'autonomo' },
      { id: doBruno, papel: 'corretor', tipo: 'imobiliaria' },
    ]);
  });

  it('endereço: diz se está livre e sugere outro', async () => {
    const conferir = (pessoa: Pessoa, slug: string) =>
      comoUsuario(de(pessoa.nav), 'org.checkSlug', { slug }, ({ noBanco, sessao }) =>
        noBanco((tx) => verificarSlug(tx, slug, sessao.organizacaoId)),
      );
    expect(await conferir(ana, 'endereco-livre')).toEqual({
      disponivel: true,
      motivo: null,
      sugestao: null,
    });
    expect(await conferir(ana, 'carla-corretora')).toEqual({
      disponivel: false,
      motivo: 'em_uso',
      sugestao: 'carla-corretora-imoveis',
    });
    expect(await conferir(carla, 'carla-corretora')).toMatchObject({ disponivel: true });
    expect(await conferir(ana, 'admin')).toMatchObject({
      disponivel: false,
      motivo: 'reservado',
      sugestao: 'admin-imoveis',
    });
  });
});

describe('sem organização, plataforma e plugin', () => {
  let nova: Pessoa;
  beforeAll(async () => {
    nova = await contaLogada(ambiente, 'nova@exemplo.test');
  });

  it('quem não tem organização não passa em função de membro', async () => {
    expect(await contextoDoPainel(de(nova.nav))).toMatchObject({ organizacoes: [], atual: null });
    await expect(orgGet(de(nova.nav))).rejects.toMatchObject(falha('sem_permissao'));
    const anonimo = { ...de(nova.nav), headers: new Headers() };
    expect(await contextoDoPainel(anonimo)).toBeNull();
    await expect(orgGet(anonimo)).rejects.toMatchObject(falha('nao_autenticado'));
  });

  it('o executor tem de ser o do nível do contrato', async () => {
    await expect(
      comoUsuario(de(nova.nav), 'org.get', {}, () => Promise.reject(new Error('não chega'))),
    ).rejects.toThrow('"membro"');
  });

  it('acesso de plataforma exige admin com as duas etapas', async () => {
    await expect(exigirPlataforma(de(nova.nav))).rejects.toMatchObject(falha('sem_permissao'));
    const virar = (twoFactorEnabled: boolean) =>
      database.db
        .update(user)
        .set({ adminPlataforma: true, twoFactorEnabled })
        .where(eq(user.id, nova.userId));
    await virar(false);
    await expect(exigirPlataforma(de(nova.nav))).rejects.toMatchObject(falha('sem_permissao'));
    expect(await contextoDoPainel(de(nova.nav))).toMatchObject({ organizacoes: [], atual: null });
    await virar(true);
    expect(await exigirPlataforma(de(nova.nav))).toMatchObject({ userId: nova.userId });
  });

  it('as rotas do plugin de organizações não atendem o navegador', async () => {
    for (const [rota, corpo] of [
      ['/organization/list', undefined],
      ['/organization/create', { name: 'Atalho', slug: 'atalho' }],
      ['/organization/set-active', { organizationId: 'qualquer' }],
      ['/organization/invite-member', { email: 'x@exemplo.test', role: 'admin' }],
      ['/organization/update', { data: { name: 'Outro' } }],
    ] as const) {
      expect((await nova.nav.pedir(rota, corpo)).status, rota).toBe(404);
    }
  });
});
