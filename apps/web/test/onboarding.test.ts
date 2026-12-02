// Onboarding (E09-03) sobre um banco temporário, com os logins dos papéis (`auth`, `app` e
// `admin`): endereço e CRECI por `org.update`, aceites, `feature_flag`, boas-vindas e a decisão
// do CRECI que a E16-01 dispara. A vitrine é conferida pela leitura pública do banco.
import {
  auditLog,
  consent,
  creciReview,
  featureFlag,
  listing,
  listingPublic,
  membership,
  organization,
  user,
  withPublicHost,
} from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { QueueMessage, type FnInput } from '@imobiliary/shared/contracts';
import { and, asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { comoMembro, exigirMembro } from '../src/server/org/acesso';
import { criarOrganizacao, trocarOrganizacao } from '../src/server/org/contas';
import { decidirCreci, type PublicarAviso } from '../src/server/org/creci';
import { atualizarOrganizacao } from '../src/server/org/editar';
import { concluirOnboarding, lerOnboarding, salvarDados } from '../src/server/org/onboarding';
import { contaLogada, montarAuth } from './auth-apoio';

// Banco remoto e scrypt: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });
vi.spyOn(console, 'info').mockImplementation(() => undefined);

type Pessoa = Awaited<ReturnType<typeof contaLogada>>;
type Login = Awaited<ReturnType<typeof connectAs>>;

const IP = 'a'.repeat(64);
const DIA = 24 * 60 * 60 * 1000;

let database: TestDatabase;
let loginAuth: Login;
let loginApp: Login;
let loginAdmin: Login;
let ambiente: ReturnType<typeof montarAuth>;
let admin: Pessoa;

beforeAll(async () => {
  database = await createTestDatabase();
  [loginAuth, loginApp, loginAdmin] = await Promise.all([
    connectAs(database.url, 'auth'),
    connectAs(database.url, 'app'),
    connectAs(database.url, 'admin'),
  ]);
  ambiente = montarAuth(loginAuth.db);
  admin = await contaLogada(ambiente, 'admin@exemplo.test', 'Admin Teste');
  await database.db.update(user).set({ adminPlataforma: true }).where(eq(user.id, admin.userId));
});

afterAll(async () => {
  await Promise.all([loginAuth?.close(), loginApp?.close(), loginAdmin?.close()]);
  await database?.drop();
});

const de = (pessoa: Pessoa) => ({
  auth: ambiente.auth,
  authDb: loginAuth.db,
  db: loginApp.db,
  headers: pessoa.nav.headers(),
});

let contas = 0;
async function novaConta(tipo: 'autonomo' | 'imobiliaria' = 'autonomo') {
  const n = ++contas;
  const pessoa = await contaLogada(ambiente, `conta${n}@exemplo.test`, `Pessoa ${n}`);
  const { orgId } = await criarOrganizacao(de(pessoa), {
    tipo,
    nome: `Conta ${n}`,
    creciNumero: '12345',
    creciUf: 'SP',
  });
  return { pessoa, orgId, slug: `conta-${n}` };
}

const membroDe = (pessoa: Pessoa) => exigirMembro(de(pessoa));
const estado = async (pessoa: Pessoa) => lerOnboarding(await membroDe(pessoa));
const atualizar = (pessoa: Pessoa, dados: FnInput<'org.update'>) =>
  comoMembro(de(pessoa), 'org.update', dados, atualizarOrganizacao);

const DADOS = {
  nome: 'Marina Toledo',
  telefone: '(11) 91234-5678',
  termos: 'v1',
  dpa: 'v1',
  avisoWhatsapp: 'v1',
};
const salvar = async (pessoa: Pessoa, dados: object = DADOS) =>
  salvarDados(await membroDe(pessoa), dados, IP);

function fila() {
  const mensagens: QueueMessage[] = [];
  const publicar = vi.fn<PublicarAviso>((m) => {
    mensagens.push(QueueMessage.parse(m));
    return Promise.resolve();
  });
  return { mensagens, publicar };
}
const semFila: PublicarAviso = () => Promise.reject(new Error('fila fora do ar'));

const orgNoBanco = async (orgId: string) =>
  (await database.db.select().from(organization).where(eq(organization.id, orgId)))[0]!;
const revisoes = (orgId: string) =>
  database.db
    .select()
    .from(creciReview)
    .where(eq(creciReview.orgId, orgId))
    .orderBy(asc(creciReview.criadoEm));
const falha = (code: string) => ({ body: { code } });

describe('org.update', () => {
  let conta: Awaited<ReturnType<typeof novaConta>>;
  let outra: Awaited<ReturnType<typeof novaConta>>;
  beforeAll(async () => {
    conta = await novaConta();
    outra = await novaConta();
  });

  it('troca o endereço; recusa reservado e em uso', async () => {
    const saida = await atualizar(conta.pessoa, { slug: 'marina-toledo' });
    expect(saida.organizacao.slug).toBe('marina-toledo');
    expect(saida.vitrineUrl).toBe('https://marina-toledo.imobiliary.com.br');
    for (const slug of ['painel', outra.slug]) {
      await expect(atualizar(conta.pessoa, { slug })).rejects.toMatchObject(
        falha('slug_indisponivel'),
      );
    }
    expect((await orgNoBanco(conta.orgId)).slug).toBe('marina-toledo');
  });

  it('dois pedidos pelo mesmo endereço: o banco escolhe um', async () => {
    const pedidos = await Promise.allSettled(
      [conta, outra].map((c) => atualizar(c.pessoa, { slug: 'disputado' })),
    );
    expect(pedidos.map((p) => p.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(pedidos.find((p) => p.status === 'rejected')).toMatchObject({
      reason: falha('slug_indisponivel'),
    });
  });

  it('confere o tipo do CRECI, deixa a logo para a E09-04 e é só de quem administra', async () => {
    await expect(
      atualizar(conta.pessoa, { creci: { numero: '9', uf: 'SP', tipo: 'J' } }),
    ).rejects.toMatchObject(falha('validacao'));
    await expect(atualizar(conta.pessoa, { logo: null })).rejects.toMatchObject(
      falha('nao_implementado'),
    );
    const corretor = await contaLogada(ambiente, 'corretor@exemplo.test');
    await database.db
      .insert(membership)
      .values({ orgId: conta.orgId, userId: corretor.userId, papel: 'corretor' });
    await trocarOrganizacao(de(corretor), { orgId: conta.orgId });
    await expect(atualizar(corretor, { slug: 'tomado' })).rejects.toMatchObject(
      falha('sem_permissao'),
    );
    // O corretor responde só pelos próprios dados e termos: o contrato de dados é da conta.
    await salvar(corretor, { ...DADOS, dpa: null });
    expect(await estado(corretor)).toMatchObject({ gestor: false, dadosCompletos: true });
  });
});

describe('dados e aceites', () => {
  let conta: Awaited<ReturnType<typeof novaConta>>;
  beforeAll(async () => {
    conta = await novaConta('imobiliaria');
  });
  const aceites = () =>
    database.db
      .select()
      .from(consent)
      .where(eq(consent.ipHash, IP))
      .then((linhas) =>
        linhas.filter((c) => [conta.pessoa.userId, conta.orgId].includes(c.titularId)),
      );

  it('sem os aceites obrigatórios, nada é gravado', async () => {
    expect(await estado(conta.pessoa)).toMatchObject({
      gestor: true,
      dadosCompletos: false,
      aceites: { termos: false, dpa: false },
      creci: { numero: '12345', uf: 'SP', tipo: 'J' },
      situacao: { estado: 'em_validacao' },
      concluido: false,
    });
    for (const sem of ['termos', 'dpa']) {
      await expect(salvar(conta.pessoa, { ...DADOS, [sem]: null })).rejects.toMatchObject(
        falha('validacao'),
      );
    }
    await expect(salvar(conta.pessoa, { ...DADOS, telefone: '123' })).rejects.toMatchObject(
      falha('validacao'),
    );
    await expect(salvar(conta.pessoa, { ...DADOS, termos: 'v999' })).rejects.toThrow(/Versão/);
    expect((await estado(conta.pessoa)).usuario.telefone).toBe('');
    expect(await aceites()).toEqual([]);
  });

  it('grava versão e ip_hash de termos, contrato de dados e aviso; desmarcar revoga', async () => {
    await salvar(conta.pessoa);
    await salvar(conta.pessoa); // repetir não duplica
    expect(await estado(conta.pessoa)).toMatchObject({
      dadosCompletos: true,
      usuario: { nome: 'Marina Toledo', telefone: '11912345678', avisoWhatsapp: true },
    });
    const gravados = await aceites();
    expect(gravados.map((c) => [c.finalidade, c.titularTipo, c.textoVersao]).sort()).toEqual([
      ['aviso_whatsapp', 'usuario', 'v1'],
      ['dpa', 'org', 'v1'],
      ['termos', 'usuario', 'v1'],
    ]);

    // Já aceitos, os obrigatórios não voltam a ser pedidos.
    await salvar(conta.pessoa, { ...DADOS, termos: null, dpa: null, avisoWhatsapp: null });
    expect((await estado(conta.pessoa)).usuario.avisoWhatsapp).toBe(false);
    const aviso = (await aceites()).find((c) => c.finalidade === 'aviso_whatsapp')!;
    expect(aviso.revogadoEm).not.toBeNull();
  });
});

describe('importação e conclusão', () => {
  let conta: Awaited<ReturnType<typeof novaConta>>;
  beforeAll(async () => {
    conta = await novaConta();
  });

  it('a importação só aparece com a feature_flag ligada; a da conta vale mais', async () => {
    const importacao = async () => (await estado(conta.pessoa)).importacao;
    expect(await importacao()).toBe(false);
    await database.db.insert(featureFlag).values({ chave: 'importacao', valor: true });
    expect(await importacao()).toBe(true);
    await database.db
      .insert(featureFlag)
      .values({ chave: 'importacao', orgId: conta.orgId, valor: false });
    expect(await importacao()).toBe(false);
    await database.db.delete(featureFlag);
  });

  it('boas-vindas saem uma vez; fila fora do ar não prende e o aviso sai depois', async () => {
    const { mensagens, publicar } = fila();
    const concluir = async (como: PublicarAviso) =>
      concluirOnboarding(await membroDe(conta.pessoa), como);
    await expect(concluir(publicar)).rejects.toMatchObject(falha('conflito'));
    await salvar(conta.pessoa);

    const tentadas: string[] = [];
    await concluir((m) => {
      tentadas.push(m.id);
      return semFila(m);
    });
    expect((await estado(conta.pessoa)).concluido).toBe(true);
    await concluir(publicar);
    await concluir(publicar);
    expect(mensagens).toMatchObject([
      {
        tipo: 'notify.send',
        id: tentadas[0],
        dados: {
          destinatario: { tipo: 'usuario', orgId: conta.orgId, userId: conta.pessoa.userId },
          aviso: { modelo: 'boas_vindas' },
        },
      },
    ]);
  });
});

describe('decisão do CRECI (E16-01)', () => {
  let conta: Awaited<ReturnType<typeof novaConta>>;
  const decidir = (
    decisao: Parameters<typeof decidirCreci>[2],
    publicar: PublicarAviso,
    agora?: Date,
    adminId = admin.userId,
  ) => decidirCreci({ db: loginAdmin.db, publicar, agora }, { adminId }, decisao);
  const aprovar = (publicar: PublicarAviso, agora?: Date) =>
    decidir({ orgId: conta.orgId, decisao: 'aprovado' }, publicar, agora);
  const recusar = (publicar: PublicarAviso, motivo = 'Número não encontrado') =>
    decidir({ orgId: conta.orgId, decisao: 'recusado', motivo }, publicar);
  /** O que um visitante vê na vitrine desta conta. */
  const naVitrine = async () =>
    withPublicHost(loginApp.db, `${conta.slug}.imobiliary.com.br`, (tx) =>
      tx.select({ codigo: listingPublic.codigo }).from(listingPublic),
    );

  beforeAll(async () => {
    conta = await novaConta();
    await database.db.insert(listing).values({
      orgId: conta.orgId,
      responsavelId: conta.pessoa.userId,
      codigo: 'PRIMEIRO',
      slug: 'primeiro',
      status: 'publicado',
      publicadoEm: new Date(),
      geom: { lat: -23.66, lon: -46.53 },
      nivelLocalizacao: 'exata',
    });
  });

  it('só o admin decide', async () => {
    const { publicar } = fila();
    await expect(
      decidir(
        { orgId: conta.orgId, decisao: 'aprovado' },
        publicar,
        undefined,
        conta.pessoa.userId,
      ),
    ).rejects.toThrow();
    expect(publicar).not.toHaveBeenCalled();
    expect(await revisoes(conta.orgId)).toEqual([]);
    expect(await naVitrine()).toEqual([]);
  });

  it('recusa com motivo, avisa os gestores e nada fica público', async () => {
    const { mensagens, publicar } = fila();
    await recusar(publicar);
    await recusar(publicar); // repetida: mesmo aviso, sem nova linha
    expect(await revisoes(conta.orgId)).toHaveLength(1);
    expect(mensagens).toHaveLength(2);
    expect(mensagens[1]!.id).toBe(mensagens[0]!.id);
    expect(mensagens[0]).toMatchObject({
      dados: {
        destinatario: { tipo: 'gestores', orgId: conta.orgId },
        aviso: { modelo: 'creci_recusado', motivo: 'Número não encontrado' },
      },
    });
    expect((await estado(conta.pessoa)).situacao).toEqual({
      estado: 'recusado',
      motivo: 'Número não encontrado',
    });
    expect((await orgNoBanco(conta.orgId)).statusConta).toBe('em_validacao');
    expect(await naVitrine()).toEqual([]);
  });

  it('corrigir (ou reenviar) o CRECI volta para a fila', async () => {
    const creci = { numero: '12345', uf: 'SP', tipo: 'F' } as const;
    await atualizar(conta.pessoa, { creci });
    expect((await estado(conta.pessoa)).situacao).toEqual({ estado: 'em_validacao' });
    await recusar(fila().publicar, 'Nome diferente');
    await atualizar(conta.pessoa, { creci: { ...creci, numero: '54321' } });
    expect((await estado(conta.pessoa)).situacao).toEqual({ estado: 'em_validacao' });
    expect((await orgNoBanco(conta.orgId)).creciNumero).toBe('54321');
    expect(await revisoes(conta.orgId)).toHaveLength(2);
  });

  const inicio = new Date('2026-12-02T12:00:00Z');

  it('aprovar libera a vitrine, começa o teste de 14 dias, audita e avisa', async () => {
    // A fila cai: a decisão fica gravada e repetir manda o aviso.
    await expect(aprovar(semFila, inicio)).rejects.toMatchObject(falha('servico_indisponivel'));
    const { mensagens, publicar } = fila();
    await expect(aprovar(publicar)).resolves.toEqual({ orgId: conta.orgId, statusConta: 'teste' });
    expect(await orgNoBanco(conta.orgId)).toMatchObject({
      statusConta: 'teste',
      creciValidadoEm: inicio,
      testeTerminaEm: new Date(inicio.getTime() + 14 * DIA),
    });
    const gravadas = await revisoes(conta.orgId);
    expect(gravadas).toHaveLength(3);
    expect(gravadas[2]).toMatchObject({ decisao: 'aprovado', revisorId: admin.userId });
    expect(mensagens).toMatchObject([
      { id: `creci-${gravadas[2]!.id}`, dados: { aviso: { modelo: 'creci_aprovado' } } },
    ]);
    const auditoria = await database.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.orgId, conta.orgId), eq(auditLog.acao, 'admin.creci.decidir')));
    expect(auditoria.length).toBeGreaterThanOrEqual(3);
    expect(auditoria.every((a) => a.atorId === admin.userId)).toBe(true);
    expect(await naVitrine()).toEqual([{ codigo: 'PRIMEIRO' }]);
    expect(await estado(conta.pessoa)).toMatchObject({
      situacao: { estado: 'aprovado' },
      testeTerminaEm: new Date(inicio.getTime() + 14 * DIA).toISOString(),
    });
    await expect(recusar(publicar)).rejects.toMatchObject(falha('conflito'));
  });

  it('CRECI trocado tira a vitrine do ar; aprovar de novo não reinicia o teste', async () => {
    await atualizar(conta.pessoa, { creci: { numero: '777', uf: 'SP', tipo: 'F' } });
    expect(await naVitrine()).toEqual([]);
    await aprovar(fila().publicar, new Date(inicio.getTime() + 10 * DIA));
    expect((await orgNoBanco(conta.orgId)).testeTerminaEm).toEqual(
      new Date(inicio.getTime() + 14 * DIA),
    );
    expect(await naVitrine()).toEqual([{ codigo: 'PRIMEIRO' }]);
  });

  it('organização beta é aprovada sem entrar em teste', async () => {
    const beta = await novaConta();
    await database.db
      .update(organization)
      .set({ beta: true })
      .where(eq(organization.id, beta.orgId));
    await decidir({ orgId: beta.orgId, decisao: 'aprovado' }, fila().publicar);
    expect(await orgNoBanco(beta.orgId)).toMatchObject({
      statusConta: 'ativa',
      testeTerminaEm: null,
    });
  });
});
