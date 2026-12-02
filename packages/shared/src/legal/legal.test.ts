import { describe, expect, it } from 'vitest';

import { demoListings, demoOrgPrivate, demoUser } from '../stubs';
import {
  type Bloco,
  bloqueiosPorCreci,
  checarIdentificacao,
  checarImovelPublico,
  checarPagina,
  distanciasSemLinhaReta,
  ehContato,
  type Esperado,
  lerCreci,
  type Pagina,
} from '.';

const bloco = (...trechos: [string, number][]): Bloco => ({
  trechos: trechos.map(([texto, fontePx]) => ({ texto, fontePx })),
  escopos: [0],
  textoLivre: false,
  medida: null,
});

describe('CRECI', () => {
  const esperado = { nome: 'Marina Toledo', creci: 'CRECI-SP 123456-F' };
  const checar = (creci: string, fonte: number, nome = 48) =>
    checarIdentificacao([bloco(['Marina Toledo', nome]), bloco([creci, fonte])], esperado, 'ficha');

  it.each(['CRECI-SP 123456-F', 'CRECI/SP 123.456-F', 'creci sp nº 123456 - f'])('lê %s', (t) => {
    expect(lerCreci(t)).toBe('CRECI-SP 123456-F');
  });

  it.each(['CRECI 123456-F', 'CRECI-SP 123456', 'CRECI-SP 123456-X', 'consulte o CRECI'])(
    'não aceita %s',
    (texto) => expect(lerCreci(texto)).toBeNull(),
  );

  it('aceita a partir de 25% do nome e nunca abaixo do piso de leitura', () => {
    expect(checar('CRECI-SP 123456-F', 12)).toEqual([]);
    expect(checar('CRECI-SP 123456-F', 11.9)).not.toEqual([]);
    expect(checar('CRECI-SP 123456-F', 10, 16)).toEqual([]);
    expect(checar('CRECI-SP 123456-F', 9, 16)).not.toEqual([]);
  });

  it('reprova CRECI de outro número, de outro tipo, recortado ou sem o nome ao lado', () => {
    expect(checar('CRECI-SP 999999-F', 14)).not.toEqual([]);
    expect(checar('CRECI-SP 123456-J', 14)).not.toEqual([]);
    const recortado = bloco(['CRECI-SP 123456-F', 14]);
    recortado.trechos[0]!.cortado = true;
    expect(
      checarIdentificacao([bloco(['Marina Toledo', 20]), recortado], esperado, 'x'),
    ).not.toEqual([]);
    expect(checarIdentificacao([bloco(['CRECI-SP 123456-F', 14])], esperado, 'x')).not.toEqual([]);
  });

  it('vale a menor letra de um número partido em vários trechos', () => {
    const partido = bloco(['Marina Toledo ', 20], ['CRECI-SP ', 14], ['123456-F', 6]);
    expect(checarIdentificacao([partido], esperado, 'x')[0]?.mensagem).toContain('6px');
  });

  it('bloqueia a publicação sem CRECI validado', () => {
    expect(bloqueiosPorCreci(demoOrgPrivate, demoUser)).toEqual([]);
    for (const org of [
      { ...demoOrgPrivate, creciValidadoEm: null },
      { ...demoOrgPrivate, statusConta: 'em_validacao' as const },
      { ...demoOrgPrivate, tipo: 'imobiliaria' as const },
    ])
      expect(bloqueiosPorCreci(org, demoUser)).not.toEqual([]);
    expect(bloqueiosPorCreci(demoOrgPrivate, { creci: null })).not.toEqual([]);
  });
});

describe('distância', () => {
  it.each([
    '420 m linha reta',
    '1,25 km em linha reta · 20 min a pé',
    'Parque (400 m, em linha reta)',
    'em linha reta, a 650 m',
    '30 m² por R$ 1,48 mi, a 5 min',
    '400 m linha reta, 700 m em linha reta',
  ])('aceita %s', (texto) => expect(distanciasSemLinhaReta(texto)).toEqual([]));

  it.each([
    ['420 m', 1],
    ['1.5 km do centro', 1],
    ['a 650 metros da estação', 1],
    ['500 mts do metrô', 1],
    ['400 m e 700 m em linha reta', 1],
    ['400 m linha reta · 700 m', 1],
    ['420 m. A distância é em linha reta.', 1],
  ])('reprova %s', (texto, faltas) => expect(distanciasSemLinhaReta(texto)).toHaveLength(faltas));

  it('em texto do corretor, cobra a proximidade e deixa passar a medida do imóvel', () => {
    const livre = (texto: string) => distanciasSemLinhaReta(texto, { textoLivre: true });
    for (const texto of [
      'a 650 m da estação',
      'Fica a apenas 300 m',
      '500 m do Parque Celso Daniel',
      'distante 2 km',
      '200 metros de distância',
    ])
      expect(livre(texto), texto).toHaveLength(1);
    for (const texto of [
      'Terreno com 10 m de frente',
      'pé-direito de 6 m',
      'a 650 m em linha reta',
    ])
      expect(livre(texto), texto).toEqual([]);
  });
});

describe('dados públicos', () => {
  const [ativo] = demoListings;
  const vendido = demoListings.find((item) => item.status === 'vendido')!;

  it('aceita a ficha correta e reprova cada falha legal', () => {
    expect(checarImovelPublico(vendido)).toEqual([]);
    const regras = (imovel: typeof vendido) => checarImovelPublico(imovel).map((v) => v.regra);
    expect(regras({ ...vendido, preco: 1 })).toEqual(['anuncio']);
    expect(regras({ ...vendido, iptuAnual: 1 })).toEqual(['anuncio']);
    expect(regras({ ...ativo!, descricao: 'A 650 m da estação' })).toEqual(['distancia']);
    expect(regras({ ...ativo!, corretor: { ...ativo!.corretor, creci: null as never } })).toEqual([
      'creci',
    ]);
    expect(checarImovelPublico(ativo!, { tipo: 'imobiliaria' })).toHaveLength(1);
  });
});

describe('página', () => {
  const vazia: Pagina = { escopos: [], blocos: [], controles: [] };
  const vitrine: Esperado = {
    tipo: 'vitrine',
    cabecalho: [{ nome: 'Marina', creci: 'CRECI-SP 1-F' }],
  };

  it('página vazia reprova e diz o que ficou sem alvo', () => {
    const { violacoes, semAlvo } = checarPagina(vazia, vitrine);
    expect(violacoes.map((v) => v.regra)).toEqual([
      'creci',
      'atribuicao',
      'atribuicao',
      'atribuicao',
    ]);
    expect(semAlvo).toHaveLength(2);
  });

  it('registro que não pede nada é reprovado', () => {
    for (const esperado of [
      { tipo: 'vitrine' },
      { tipo: 'ficha' },
      { tipo: 'ficha', ficha: { status: 'publicado', identificacoes: [] } },
    ] satisfies Esperado[])
      expect(checarPagina(vazia, esperado).violacoes[0]?.regra).toBe('registro');
  });

  it('reconhece contato e não confunde compartilhar', () => {
    const controle = (rotulo: string, href: string | null = null) => ({
      rotulo,
      href,
      marca: null,
      escopos: [],
    });
    expect(ehContato(controle('Pedir visita'))).toBe(true);
    expect(ehContato(controle('', 'https://wa.me/5511900000000'))).toBe(true);
    expect(ehContato(controle('Compartilhar no WhatsApp', 'https://wa.me/?text=x'))).toBe(false);
    expect(ehContato(controle('Ver fotos', '/imovel'))).toBe(false);
  });
});
