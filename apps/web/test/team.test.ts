// Convites e assentos (E12-01) sobre um banco temporário, com os logins `app` (RLS) e `auth`. A
// fila `notify.send` e a cobrança (E15-05) são falsas. As telas: e2e/equipe.e2e.ts.
import {
  invitation,
  lead,
  leadEvent,
  listing,
  membership,
  organization,
  user,
} from '@imobiliary/db';
import { connectAs, createTestDatabase, type TestDatabase } from '@imobiliary/db/testing';
import { QueueMessage } from '@imobiliary/shared/contracts';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { lerSessao } from '../src/server/auth/sessao';
import { comoMembro, comoUsuario, exigirMembro } from '../src/server/org/acesso';
import { criarOrganizacao, trocarOrganizacao } from '../src/server/org/contas';
import { contarAssentos, type Assentos } from '../src/server/team/assentos';
import type { CobrancaDeAssentos } from '../src/server/team/cobranca';
import {
  aceitarConvite,
  CONVITES_POR_DIA,
  convidar,
  verConvite,
  type MensagemDeAviso,
} from '../src/server/team/convites';
import { removerDaEquipe } from '../src/server/team/remocao';
import { contaLogada, montarAuth, type Navegador } from './auth-apoio';

// Banco remoto e scrypt: folga para máquina carregada.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 300_000 });
vi.spyOn(console, 'info').mockImplementation(() => undefined);
vi.spyOn(console, 'error').mockImplementation(() => undefined);

const DIA = 24 * 60 * 60 * 1000;

let database: TestDatabase;
let logins: Awaited<ReturnType<typeof connectAs>>[] = [];
let ambiente: ReturnType<typeof montarAuth>;

const fila: MensagemDeAviso[] = [];
const publicar = (mensagem: MensagemDeAviso) => Promise.resolve(fila.push(mensagem));
const cobrados: { orgId: string; assentos: Assentos }[] = [];
const cobranca: CobrancaDeAssentos = {
  assentosMudaram: (evento) => Promise.resolve(void cobrados.push(evento)),
};

type Pessoa = Awaited<ReturnType<typeof contaLogada>>;

/** O que o Worker monta por requisição (`servidor.ts`). */
const de = (nav: Navegador) => ({
  auth: ambiente.auth,
  authDb: logins[1]!.db,
  db: logins[0]!.db,
  headers: nav.headers(),
});
const anonimo = () => ({ ...de(pessoas.dona.nav), headers: new Headers() });

const convite = (quem: Pessoa, data: object, publicador = publicar, agora?: Date) =>
  comoMembro(de(quem.nav), 'team.invite', data, (contexto, entrada) =>
    convidar(contexto, entrada, publicador, agora),
  );
const aceite = (quem: Pessoa, token: string, tipo = 'F') => {
  const amb = de(quem.nav);
  const data = { token, creci: { numero: '24680', uf: 'SP', tipo } };
  return comoUsuario(amb, 'team.accept', data, (contexto, entrada) =>
    aceitarConvite(amb, contexto, entrada, cobranca),
  );
};
const remocao = (quem: Pessoa, userId: string, novoResponsavelId: string) =>
  comoMembro(de(quem.nav), 'team.remove', { userId, novoResponsavelId }, (contexto, entrada) =>
    removerDaEquipe(contexto, entrada, cobranca),
  );

const tokenDe = async (id: string) =>
  (await database.db.select().from(invitation).where(eq(invitation.id, id)))[0]!.token!;
const vinculos = (userId: string, orgId = imobiliaria) =>
  database.db
    .select()
    .from(membership)
    .where(and(eq(membership.orgId, orgId), eq(membership.userId, userId)));
/** Convida e aceita. */
async function entrarNaEquipe(quem: Pessoa, papel: 'admin' | 'corretor' = 'corretor') {
  const { id } = await convite(pessoas.dona, { email: quem.email, papel });
  await aceite(quem, await tokenDe(id));
}

const falha = (code: string) => ({ body: { code } });

const NOMES = ['dona', 'bia', 'caio', 'dani', 'eva', 'fora'] as const;
let pessoas: Record<(typeof NOMES)[number], Pessoa>;
let imobiliaria: string;
let alheia: string;

beforeAll(async () => {
  database = await createTestDatabase();
  logins = await Promise.all([connectAs(database.url, 'app'), connectAs(database.url, 'auth')]);
  ambiente = montarAuth(logins[1]!.db);
  const criadas: [string, Pessoa][] = [];
  for (const nome of NOMES)
    criadas.push([nome, await contaLogada(ambiente, `${nome}@exemplo.test`)]);
  pessoas = Object.fromEntries(criadas) as typeof pessoas;
  const org = (quem: Pessoa, tipo: 'autonomo' | 'imobiliaria', nome: string) =>
    criarOrganizacao(de(quem.nav), { tipo, nome, creciNumero: '12345', creciUf: 'SP' });
  imobiliaria = (await org(pessoas.dona, 'imobiliaria', 'Alfa Imóveis')).orgId;
  alheia = (await org(pessoas.fora, 'imobiliaria', 'Beta Imóveis')).orgId;
});
afterAll(async () => {
  await Promise.all(logins.map((l) => l.close()));
  await database?.drop();
});

describe('assentos', () => {
  it('conta quem está ativo e cobra no mínimo dois', () => {
    const v = (papel: 'owner' | 'corretor' | 'assistente', ativo = true) => ({ papel, ativo });
    expect(contarAssentos([v('owner')])).toEqual({ ativos: 1, cobrados: 2 });
    expect(
      contarAssentos([
        v('owner'),
        v('corretor'),
        v('corretor'),
        v('corretor', false),
        v('assistente'),
      ]),
    ).toEqual({ ativos: 3, cobrados: 3 });
  });
});

describe('convite', () => {
  it('grava o convite de 7 dias e publica o aviso, sem dado pessoal na fila', async () => {
    const agora = new Date();
    const criado = await convite(
      pessoas.dona,
      { email: 'BIA@exemplo.test', papel: 'corretor' },
      publicar,
      agora,
    );
    expect(criado).toMatchObject({
      email: pessoas.bia.email,
      papel: 'corretor',
      status: 'pending',
    });
    expect(Date.parse(criado.expiraEm)).toBe(agora.getTime() + 7 * DIA);
    expect(await tokenDe(criado.id)).toMatch(/^[\w-]{43}$/);
    const mensagem = fila.at(-1)!;
    expect(QueueMessage.parse(mensagem)).toMatchObject({
      tipo: 'notify.send',
      dados: {
        destinatario: { tipo: 'convidado', orgId: imobiliaria, invitationId: criado.id },
        aviso: { modelo: 'convite_equipe', invitationId: criado.id },
      },
    });
    expect(JSON.stringify(mensagem)).not.toContain('exemplo.test');
  });

  it('convidar de novo troca o link: o anterior deixa de valer', async () => {
    const pedido = { email: pessoas.bia.email, papel: 'corretor' };
    const antigo = await tokenDe((await convite(pessoas.dona, pedido)).id);
    const novo = await tokenDe((await convite(pessoas.dona, pedido)).id);
    expect(await verConvite(anonimo(), { token: antigo })).toEqual({ situacao: 'invalido' });
    await expect(aceite(pessoas.bia, antigo)).rejects.toMatchObject(falha('nao_encontrado'));
    expect(await verConvite(anonimo(), { token: novo })).toEqual({
      situacao: 'valido',
      organizacao: 'Alfa Imóveis',
      email: 'b***@exemplo.test',
      conta: null,
    });
  });

  it('vence em 7 dias', async () => {
    const passado = new Date(Date.now() - 7 * DIA - 1000);
    const pedido = { email: pessoas.caio.email, papel: 'corretor' };
    const token = await tokenDe((await convite(pessoas.dona, pedido, publicar, passado)).id);
    expect(await verConvite(de(pessoas.caio.nav), { token })).toEqual({ situacao: 'vencido' });
    await expect(aceite(pessoas.caio, token)).rejects.toMatchObject(falha('link_expirado'));
    expect(await vinculos(pessoas.caio.userId)).toEqual([]);
  });

  it('sem aviso publicado, não fica convite aberto', async () => {
    const quebrada = () => Promise.reject(new Error('fila fora'));
    await expect(
      convite(pessoas.dona, { email: 'sem-fila@exemplo.test', papel: 'corretor' }, quebrada),
    ).rejects.toMatchObject(falha('servico_indisponivel'));
    const linhas = await database.db
      .select()
      .from(invitation)
      .where(eq(invitation.email, 'sem-fila@exemplo.test'));
    expect(linhas.map((l) => l.status)).toEqual(['canceled']);
  });

  it('só imobiliária ativa convida, e só quem administra', async () => {
    const pedido = { email: 'novo@exemplo.test', papel: 'corretor' };
    await expect(convite(pessoas.dona, { ...pedido, papel: 'owner' })).rejects.toMatchObject(
      falha('validacao'),
    );
    await expect(
      convite(pessoas.dona, { ...pedido, email: pessoas.dona.email }),
    ).rejects.toMatchObject(falha('conflito'));

    const autonoma = await contaLogada(ambiente, 'solo@exemplo.test');
    const dados = { tipo: 'autonomo', nome: 'Solo', creciNumero: '1', creciUf: 'SP' };
    await criarOrganizacao(de(autonoma.nav), dados);
    await expect(convite(autonoma, pedido)).rejects.toMatchObject(falha('sem_permissao'));

    const estado = (statusConta: 'suspensa' | 'em_validacao') =>
      database.db.update(organization).set({ statusConta }).where(eq(organization.id, imobiliaria));
    await estado('suspensa');
    await expect(convite(pessoas.dona, pedido)).rejects.toMatchObject(falha('conta_inativa'));
    await estado('em_validacao');
  });

  it('tem teto de convites por dia', async () => {
    const lote = Array.from({ length: CONVITES_POR_DIA }, (_, i) => ({
      orgId: alheia,
      email: `lote${i}@exemplo.test`,
      convidadoPor: pessoas.fora.userId,
      expiraEm: new Date(Date.now() + DIA),
    }));
    await database.db.insert(invitation).values(lote);
    await expect(
      convite(pessoas.fora, { email: 'mais-um@exemplo.test', papel: 'corretor' }),
    ).rejects.toMatchObject(falha('limite_excedido'));
  });
});

describe('aceite', () => {
  let token: string;
  beforeAll(async () => {
    const { id } = await convite(pessoas.dona, { email: pessoas.bia.email, papel: 'corretor' });
    token = await tokenDe(id);
    cobrados.length = 0;
  });

  it('só com o e-mail convidado, com sessão e CRECI-F', async () => {
    expect(await verConvite(de(pessoas.caio.nav), { token })).toMatchObject({
      conta: { confere: false },
    });
    await expect(aceite(pessoas.caio, token)).rejects.toMatchObject(falha('sem_permissao'));
    await expect(aceite(pessoas.bia, token, 'J')).rejects.toMatchObject(falha('validacao'));
    const semSessao = anonimo();
    await expect(
      comoUsuario(semSessao, 'team.accept', {}, () => Promise.reject(new Error('não chega'))),
    ).rejects.toMatchObject(falha('nao_autenticado'));
    expect(await vinculos(pessoas.bia.userId)).toEqual([]);
  });

  it('cria o vínculo, grava o CRECI, seleciona a imobiliária e informa os assentos', async () => {
    expect(await verConvite(de(pessoas.bia.nav), { token })).toMatchObject({
      conta: { confere: true },
    });
    expect(await aceite(pessoas.bia, token)).toEqual({
      orgId: imobiliaria,
      userId: pessoas.bia.userId,
      papel: 'corretor',
      ativo: true,
      rodizio: false,
    });
    const [conta] = await database.db.select().from(user).where(eq(user.id, pessoas.bia.userId));
    expect(conta).toMatchObject({ creci: '24680', creciUf: 'SP' });
    const sessao = await lerSessao(ambiente.auth, pessoas.bia.nav.headers());
    expect(sessao!.organizacaoId).toBe(imobiliaria);
    expect(cobrados).toEqual([{ orgId: imobiliaria, assentos: { ativos: 2, cobrados: 2 } }]);
  });

  it('o link vale uma vez só', async () => {
    await expect(aceite(pessoas.bia, token)).rejects.toMatchObject(falha('nao_encontrado'));
    expect(await verConvite(anonimo(), { token })).toEqual({ situacao: 'invalido' });
  });

  it('dois aceites ao mesmo tempo criam um vínculo só', async () => {
    const { id } = await convite(pessoas.dona, { email: pessoas.caio.email, papel: 'corretor' });
    const novo = await tokenDe(id);
    const pedidos = await Promise.allSettled([
      aceite(pessoas.caio, novo),
      aceite(pessoas.caio, novo),
    ]);
    expect(pedidos.map((p) => p.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await vinculos(pessoas.caio.userId)).toMatchObject([{ ativo: true }]);
    expect(cobrados.at(-1)!.assentos).toEqual({ ativos: 3, cobrados: 3 });
  });
});

describe('remoção com reatribuição', () => {
  let bia: Pessoa, caio: Pessoa, dani: Pessoa, eva: Pessoa, dona: Pessoa, fora: Pessoa;
  const imoveisDe = async () =>
    Object.fromEntries(
      (await database.db.select().from(listing).where(eq(listing.orgId, imobiliaria))).map((l) => [
        l.codigo,
        l.responsavelId,
      ]),
    );

  beforeAll(async () => {
    ({ bia, caio, dani, eva, dona, fora } = pessoas);
    await entrarNaEquipe(dani, 'admin');
    const imoveis = await database.db
      .insert(listing)
      .values([
        { orgId: imobiliaria, responsavelId: bia.userId, codigo: 'BIA1' },
        { orgId: imobiliaria, responsavelId: bia.userId, codigo: 'LIXO', excluidoEm: new Date() },
        { orgId: imobiliaria, responsavelId: caio.userId, codigo: 'CAIO' },
        // A mesma pessoa em outra organização não é mexida.
        { orgId: alheia, responsavelId: bia.userId, codigo: 'FORA' },
      ])
      .returning();
    await database.db.insert(lead).values({
      orgId: imobiliaria,
      listingId: imoveis[0]!.id,
      origem: 'whatsapp',
      atribuidoA: bia.userId,
    });
    cobrados.length = 0;
  });

  it('recusa corretor, dono, a si mesmo e responsável de fora da equipe', async () => {
    await expect(remocao(bia, caio.userId, dona.userId)).rejects.toMatchObject(
      falha('sem_permissao'),
    );
    await expect(remocao(dani, dona.userId, bia.userId)).rejects.toMatchObject(
      falha('sem_permissao'),
    );
    await expect(remocao(dani, dani.userId, bia.userId)).rejects.toMatchObject(
      falha('sem_permissao'),
    );
    await expect(remocao(dona, bia.userId, bia.userId)).rejects.toMatchObject(falha('validacao'));
    for (const novo of [fora.userId, eva.userId]) {
      await expect(remocao(dona, bia.userId, novo)).rejects.toMatchObject(falha('validacao'));
    }
    await expect(remocao(dona, fora.userId, bia.userId)).rejects.toMatchObject(
      falha('nao_encontrado'),
    );
    expect((await imoveisDe()).BIA1).toBe(bia.userId);
    expect(cobrados).toEqual([]);
  });

  it('passa imóveis e leads ao escolhido, fecha o acesso e libera o assento', async () => {
    await trocarOrganizacao(de(bia.nav), { orgId: imobiliaria });
    expect(await remocao(dona, bia.userId, caio.userId)).toEqual({ imoveisReatribuidos: 2 });
    expect(await imoveisDe()).toEqual({ BIA1: caio.userId, LIXO: caio.userId, CAIO: caio.userId });
    const [outro] = await database.db.select().from(listing).where(eq(listing.codigo, 'FORA'));
    expect(outro!.responsavelId).toBe(bia.userId);
    const [contato] = await database.db.select().from(lead);
    expect(contato!.atribuidoA).toBe(caio.userId);
    expect(await database.db.select().from(leadEvent)).toMatchObject([
      { tipo: 'atribuicao', autorId: dona.userId, dados: { de: bia.userId, para: caio.userId } },
    ]);
    expect(await vinculos(bia.userId)).toMatchObject([{ ativo: false }]);
    await expect(exigirMembro(de(bia.nav))).rejects.toMatchObject(falha('sem_permissao'));
    expect(cobrados).toEqual([{ orgId: imobiliaria, assentos: { ativos: 3, cobrados: 3 } }]);
    await expect(remocao(dona, bia.userId, caio.userId)).rejects.toMatchObject(
      falha('nao_encontrado'),
    );
  });

  it('quem saiu volta com um convite novo', async () => {
    await entrarNaEquipe(bia);
    expect(await vinculos(bia.userId)).toMatchObject([{ ativo: true, papel: 'corretor' }]);
    expect(cobrados.at(-1)!.assentos).toEqual({ ativos: 4, cobrados: 4 });
  });

  it('dois administradores se removendo ao mesmo tempo: só um consegue', async () => {
    await database.db
      .update(membership)
      .set({ papel: 'admin' })
      .where(and(eq(membership.orgId, imobiliaria), eq(membership.userId, caio.userId)));
    await trocarOrganizacao(de(caio.nav), { orgId: imobiliaria });
    const pedidos = await Promise.allSettled([
      remocao(dani, caio.userId, dona.userId),
      remocao(caio, dani.userId, dona.userId),
    ]);
    expect(pedidos.map((p) => p.status).sort()).toEqual(['fulfilled', 'rejected']);
    const [{ total } = { total: 0 }] = (
      await database.db.execute<{ total: number }>(
        sql`SELECT count(*)::int AS total FROM membership WHERE org_id = ${imobiliaria} AND ativo`,
      )
    ).rows;
    expect(total).toBe(3);
  });
});
