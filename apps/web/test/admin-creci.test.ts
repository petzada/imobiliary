// Fila de validação do CRECI (E16-01) sobre um banco temporário, com os logins dos papéis (`auth`,
// `app` e `admin`): a conta de administrador criada por comando, o 2FA no primeiro acesso, a fila,
// a decisão que confere o CRECI analisado e a auditoria. No navegador: e2e/creci.e2e.ts.
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { promisify } from 'node:util';

import {
  account,
  auditLog,
  creciReview,
  listing,
  listingPublic,
  organization,
  user,
  withPublicHost,
} from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { QueueMessage, Uf, type Creci, type FnInput } from '@imobiliary/shared/contracts';
import { and, asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { exigirSessao } from '../src/server/auth/sessao';
import { BUSCA_DO_CRECI } from '../src/server/admin/busca-creci';
import { decidirCreciVisto, listarFilaDoCreci } from '../src/server/admin/creci';
import { criarAdmin } from '../src/server/admin/criar-admin';
import { comoMembro, comoPlataforma, type Ambiente } from '../src/server/org/acesso';
import { criarOrganizacao } from '../src/server/org/contas';
import type { PublicarAviso } from '../src/server/org/creci';
import { atualizarOrganizacao } from '../src/server/org/editar';
import { contaLogada, montarAuth, navegador, novaSenhaAleatoria } from './auth-apoio';
import { codigoTotp } from './totp';

// Banco remoto e scrypt: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });
vi.spyOn(console, 'info').mockImplementation(() => undefined);

type Login = Awaited<ReturnType<typeof connectAs>>;
type Pessoa = Awaited<ReturnType<typeof contaLogada>>;

const DIA = 24 * 60 * 60 * 1000;

let database: TestDatabase;
let loginAuth: Login;
let loginApp: Login;
let loginAdmin: Login;
let ambiente: ReturnType<typeof montarAuth>;
let admin: Pick<Pessoa, 'nav' | 'userId'>;

const falha = (code: string) => ({ body: { code } });

const de = (pessoa: Pick<Pessoa, 'nav'>): Ambiente => ({
  auth: ambiente.auth,
  db: loginApp.db,
  headers: pessoa.nav.headers(),
});

beforeAll(async () => {
  database = await createTestDatabase();
  [loginAuth, loginApp, loginAdmin] = await Promise.all([
    connectAs(database.url, 'auth'),
    connectAs(database.url, 'app'),
    connectAs(database.url, 'admin'),
  ]);
  ambiente = montarAuth(loginAuth.db);
});

afterAll(async () => {
  await Promise.all([loginAuth?.close(), loginApp?.close(), loginAdmin?.close()]);
  await database?.drop();
});

describe('administrador por comando, com 2FA no primeiro acesso', () => {
  const email = 'fundador@exemplo.test';
  const senha = novaSenhaAleatoria();

  it('recusa senha curta, e-mail inválido e e-mail que já tem conta', async () => {
    const dados = { email, nome: 'Fundador Teste', senha };
    await expect(criarAdmin(database.db, { ...dados, senha: 'curta-demais' })).rejects.toThrow(
      /14 a 128/,
    );
    await expect(criarAdmin(database.db, { ...dados, email: 'sem-arroba' })).rejects.toThrow(
      'E-mail inválido.',
    );
    await contaLogada(ambiente, 'ja-existe@exemplo.test');
    await expect(
      criarAdmin(database.db, { ...dados, email: 'JA-EXISTE@exemplo.test' }),
    ).rejects.toThrow(/^Já existe uma conta com este e-mail/);
    const [antiga] = await database.db
      .select()
      .from(user)
      .where(eq(user.email, 'ja-existe@exemplo.test'));
    expect(antiga!.adminPlataforma).toBe(false);
  });

  it('o comando cria a conta sem imprimir a senha nem a conexão', async () => {
    const tsx = createRequire(import.meta.url).resolve('tsx/cli');
    const app = join(import.meta.dirname, '..');
    const { stdout, stderr } = await promisify(execFile)(
      process.execPath,
      [tsx, 'src/server/admin/criar-admin.cli.ts', '--email', email, '--nome', 'Fundador Teste'],
      { cwd: app, env: { ...process.env, DATABASE_URL: database.url, ADMIN_SENHA: senha } },
    );
    const saida = stdout + stderr;
    expect(saida).toContain('Administrador criado');
    expect(saida).not.toContain(senha);
    expect(saida).not.toContain(email);
    expect(saida).not.toContain(new URL(database.url).password);

    const [criado] = await database.db.select().from(user).where(eq(user.email, email));
    expect(criado).toMatchObject({ adminPlataforma: true, twoFactorEnabled: false });
    const [conta] = await database.db.select().from(account).where(eq(account.userId, criado!.id));
    expect(conta!.password).not.toContain(senha);
    const [marca] = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.acao, 'plataforma.admin_criado'));
    expect(marca!.alvo).toBe(criado!.id);
    admin = { nav: navegador(ambiente.auth), userId: criado!.id };
  });

  it('entra, mas não usa o admin antes de ativar as duas etapas', async () => {
    expect((await admin.nav.entrar(email, senha)).status).toBe(200);
    await expect(exigirSessao(ambiente.auth, admin.nav.headers())).rejects.toMatchObject({
      message: 'Ative a verificação em duas etapas',
    });
    await expect(ver(admin)).rejects.toMatchObject(falha('sem_permissao'));

    const ativacao = await admin.nav.pedir('/two-factor/enable', { password: senha });
    const segredo = new URL(String(ativacao.corpo!.totpURI)).searchParams.get('secret')!;
    await admin.nav.pedir('/two-factor/verify-totp', { code: codigoTotp(segredo) });
    expect((await ver(admin)).total).toBeGreaterThanOrEqual(0);
  });
});

let contas = 0;
async function novaConta(creciUf: Creci['uf'] = 'SP') {
  const n = ++contas;
  const pessoa = await contaLogada(ambiente, `corretor${n}@exemplo.test`, `Pessoa ${n}`);
  const { orgId } = await criarOrganizacao(
    { ...de(pessoa), authDb: loginAuth.db },
    { tipo: 'autonomo', nome: `Corretor ${n}`, creciNumero: '12345', creciUf },
  );
  return { pessoa, orgId, host: `corretor-${n}.imobiliary.com.br` };
}

const trocarCreci = (pessoa: Pessoa, numero: string) =>
  comoMembro(
    de(pessoa),
    'org.update',
    { creci: { numero, uf: 'SP', tipo: 'F' } },
    atualizarOrganizacao,
  );

const ver = (
  pessoa: Pick<Pessoa, 'nav'>,
  entrada: FnInput<'admin.creciQueue'> = {},
  agora?: Date,
) =>
  comoPlataforma(de(pessoa), 'admin.creciQueue', entrada, ({ userId }, dados) =>
    listarFilaDoCreci(loginAdmin.db, { adminId: userId }, dados, agora),
  );

function avisos() {
  const mensagens: QueueMessage[] = [];
  const publicar = vi.fn<PublicarAviso>((m) => {
    mensagens.push(QueueMessage.parse(m));
    return Promise.resolve();
  });
  return { mensagens, publicar };
}

const decidir = (
  pessoa: Pick<Pessoa, 'nav'>,
  decisao: FnInput<'admin.creciDecide'>,
  visto: Creci,
  publicar: PublicarAviso = avisos().publicar,
) =>
  decidirCreciVisto(
    de(pessoa),
    { comBanco: (usar) => usar(loginAdmin.db), publicar },
    { decisao, visto },
  );

const doOrg = async (orgId: string, agora?: Date) =>
  (await ver(admin, { porPagina: 500 }, agora)).itens.find((item) => item.orgId === orgId);

const revisoes = (orgId: string) =>
  database.db
    .select()
    .from(creciReview)
    .where(eq(creciReview.orgId, orgId))
    .orderBy(asc(creciReview.criadoEm));

describe('fila e decisão', () => {
  it('há uma busca pública https para cada UF', () => {
    for (const uf of Uf.options) {
      expect(new URL(BUSCA_DO_CRECI[uf]!).protocol, uf).toBe('https:');
    }
    expect(Object.keys(BUSCA_DO_CRECI).sort()).toEqual([...Uf.options].sort());
  });

  it('só o admin da plataforma vê e decide', async () => {
    const { pessoa, orgId } = await novaConta();
    await expect(ver(pessoa)).rejects.toMatchObject(falha('sem_permissao'));
    const creci = { numero: '12345', uf: 'SP', tipo: 'F' } as const;
    const comBanco = vi.fn();
    await expect(
      decidirCreciVisto(
        de(pessoa),
        { comBanco, publicar: avisos().publicar },
        { decisao: { orgId, decisao: 'aprovado' }, visto: creci },
      ),
    ).rejects.toMatchObject(falha('sem_permissao'));
    // O banco do admin nem é aberto.
    expect(comBanco).not.toHaveBeenCalled();
    expect(await revisoes(orgId)).toEqual([]);
  });

  it('mostra o que foi informado, a busca da UF e o atraso, do mais antigo ao mais novo', async () => {
    const primeira = await novaConta('MG');
    const segunda = await novaConta('PR');
    const item = (await doOrg(primeira.orgId))!;
    expect(item).toMatchObject({
      nome: `Corretor ${contas - 1}`,
      tipo: 'autonomo',
      creci: { numero: '12345', uf: 'MG', tipo: 'F' },
      atrasado: false,
      buscaUrl: BUSCA_DO_CRECI.MG,
    });
    const depois = new Date(Date.parse(item.solicitadoEm) + 5 * DIA);
    expect((await doOrg(primeira.orgId, depois))!.atrasado).toBe(true);

    const tudo = await ver(admin, { porPagina: 500 });
    const ordem = tudo.itens.map((i) => i.orgId);
    expect(ordem.indexOf(primeira.orgId)).toBeLessThan(ordem.indexOf(segunda.orgId));
    const pagina = await ver(admin, { pagina: 2, porPagina: 1 });
    expect(pagina).toMatchObject({ total: tudo.total, pagina: 2, porPagina: 1 });
    expect(pagina.itens.map((i) => i.orgId)).toEqual([ordem[1]]);

    const leituras = await database.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.acao, 'admin.creci.fila'), eq(auditLog.atorId, admin.userId)));
    expect(leituras.length).toBeGreaterThan(0);
  });

  it('CRECI trocado durante a análise: nada é decidido nem avisado', async () => {
    const { pessoa, orgId } = await novaConta();
    const visto = (await doOrg(orgId))!.creci;
    await trocarCreci(pessoa, '99999');
    const { mensagens, publicar } = avisos();
    for (const decisao of [
      { orgId, decisao: 'aprovado' },
      { orgId, decisao: 'recusado', motivo: 'Não encontrado' },
    ] as const) {
      await expect(decidir(admin, decisao, visto, publicar)).rejects.toMatchObject({
        body: { code: 'conflito', message: 'O CRECI mudou. Confira de novo' },
      });
    }
    // A UF e o tipo também contam.
    const novo = (await doOrg(orgId))!.creci;
    for (const outro of [
      { ...novo, uf: 'RJ' as const },
      { ...novo, tipo: 'J' as const },
    ]) {
      await expect(
        decidir(admin, { orgId, decisao: 'aprovado' }, outro, publicar),
      ).rejects.toMatchObject(falha('conflito'));
    }
    expect(mensagens).toEqual([]);
    expect(await revisoes(orgId)).toEqual([]);
    const [org] = await database.db.select().from(organization).where(eq(organization.id, orgId));
    expect(org).toMatchObject({ creciValidadoEm: null, statusConta: 'em_validacao' });
    expect(novo.numero).toBe('99999');
  });

  it('do cadastro à aprovação: recusa com motivo, reenvio, aprovação, vitrine e teste', async () => {
    const { pessoa, orgId, host } = await novaConta();
    await database.db.insert(listing).values({
      orgId,
      responsavelId: pessoa.userId,
      codigo: 'FILA1',
      slug: 'fila-1',
      status: 'publicado',
      publicadoEm: new Date(),
      geom: { lat: -23.66, lon: -46.53 },
      nivelLocalizacao: 'exata',
    });
    const naVitrine = () =>
      withPublicHost(loginApp.db, host, (tx) =>
        tx.select({ codigo: listingPublic.codigo }).from(listingPublic),
      );
    expect(await naVitrine()).toEqual([]);

    const { mensagens, publicar } = avisos();
    const recusa = { orgId, decisao: 'recusado', motivo: 'Número não encontrado' } as const;
    const antes = (await doOrg(orgId))!;
    await decidir(admin, recusa, antes.creci, publicar);
    expect(await doOrg(orgId)).toBeUndefined();

    await trocarCreci(pessoa, '54321');
    const reenviado = (await doOrg(orgId))!;
    expect(reenviado.creci.numero).toBe('54321');
    expect(Date.parse(reenviado.solicitadoEm)).toBeGreaterThan(Date.parse(antes.solicitadoEm));

    const aprovacao = { orgId, decisao: 'aprovado' } as const;
    // Fila de avisos fora do ar: a decisão fica, e repetir só reenvia.
    await expect(
      decidir(admin, aprovacao, reenviado.creci, () => Promise.reject(new Error('fora'))),
    ).rejects.toMatchObject(falha('servico_indisponivel'));
    expect(await decidir(admin, aprovacao, reenviado.creci, publicar)).toEqual({
      orgId,
      statusConta: 'teste',
    });
    expect(await doOrg(orgId)).toBeUndefined();
    expect(await naVitrine()).toEqual([{ codigo: 'FILA1' }]);
    const [org] = await database.db.select().from(organization).where(eq(organization.id, orgId));
    expect(org!.testeTerminaEm!.getTime()).toBeGreaterThan(Date.now() + 13 * DIA);

    expect(mensagens.map((m) => m.tipo === 'notify.send' && m.dados.aviso)).toEqual([
      { modelo: 'creci_recusado', motivo: 'Número não encontrado' },
      { modelo: 'creci_aprovado' },
    ]);
    expect(await revisoes(orgId)).toMatchObject([
      { decisao: 'recusado', motivo: 'Número não encontrado', revisorId: admin.userId },
      { decisao: 'aprovado', motivo: null, revisorId: admin.userId },
    ]);
    const registro = await database.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.orgId, orgId), eq(auditLog.acao, 'admin.creci.decidir')))
      .orderBy(asc(auditLog.criadoEm));
    expect(registro.map((r) => [r.atorId, r.dados?.decisao])).toEqual([
      [admin.userId, 'recusado'],
      [admin.userId, 'aprovado'],
      // A repetição que reenviou o aviso também é um acesso registrado.
      [admin.userId, 'aprovado'],
    ]);
  });

  it('recusa sem motivo não passa pelo contrato', async () => {
    const { orgId } = await novaConta();
    const visto = (await doOrg(orgId))!.creci;
    await expect(
      decidir(admin, { orgId, decisao: 'recusado', motivo: '  ' }, visto),
    ).rejects.toMatchObject(falha('validacao'));
    expect(await revisoes(orgId)).toEqual([]);
  });
});
