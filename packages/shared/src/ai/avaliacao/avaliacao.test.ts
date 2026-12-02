import { describe, expect, it } from 'vitest';

import type { AiPhotosResult, Nearby } from '../../contracts';
import { avaliarFotos, type FotoEsperada } from './fotos';
import { emAlgarismos } from './numeros';
import { checarTextoDeIa, type FatosDoTexto } from './texto';

const entorno: Nearby[] = [
  { categoria: 'estacao', nome: 'Estação Prefeito (Exemplo)', distanciaM: 423, minutosAPe: 7 },
  { categoria: 'mercado', nome: 'Mercado 3 Irmãos (Exemplo)', distanciaM: 800, minutosAPe: 13 },
  { categoria: 'parque', nome: 'Parque Central (Exemplo)', distanciaM: 1250, minutosAPe: 20 },
];
const fatos: FatosDoTexto = {
  imovel: {
    tipo: 'apartamento',
    preco: 1_480_000,
    condominio: 483.5,
    iptuAnual: 1200,
    areaUtil: 62.5,
    areaTotal: 80,
    quartos: 2,
    suites: 1,
    banheiros: 2,
    vagas: 1,
    andar: 9,
    pavimentos: 12,
    ano: 2015,
    caracteristicas: ['portaria_24h', 'piscina'],
    bairro: 'Vila 31 de Março',
    cidade: 'Santo André',
  },
  entorno,
};

const BOM = 'Apartamento com piscina no condomínio.';
const achados = (descricao: string, titulo = 'Apartamento em Santo André') =>
  checarTextoDeIa({ titulo, descricao }, fatos).map((a) => `${a.regra}: ${a.trecho}`);

describe('números por extenso', () => {
  it.each([
    ['dois quartos e uma suíte', '2 quartos e 1 suíte'],
    ['quatrocentos e cinquenta mil reais', '450000 reais'],
    ['R$ 1,48 mi', 'R$ 1480000'],
    ['R$ 1 milhão e meio', 'R$ 1500000'],
    ['1 milhão e 200 mil', '1200000'],
    ['no nono andar de doze pavimentos', 'no 9º andar de 12 pavimentos'],
    ['a meia hora', 'a 30 minutos'],
    ['um bom lugar com um quarto', 'um bom lugar com 1 quarto'],
    ['2 e 3 quartos', '2 e 3 quartos'],
  ])('%s', (entrada, saida) => expect(emAlgarismos(entrada)).toBe(saida));
});

describe('texto fiel passa', () => {
  it.each([
    'São 2 dormitórios, sendo uma suíte, 2 banheiros e 1 vaga de garagem.',
    'Área útil de 62,5 m² e 80 m² de área total, no 9º andar de 12.',
    'Venda por R$ 1.480.000, condomínio de R$ 483,50 e IPTU anual de R$ 1.200.',
    'Preço: R$ 1,48 mi. Prédio construído em 2015, com portaria 24 h e piscina.',
    'Fica na Vila 31 de Março, em Santo André.',
    'Estação a 420 m em linha reta (7 min a pé).',
    'A 800 m em linha reta do Mercado 3 Irmãos (Exemplo).',
    'Parque a 1,25 km em linha reta, cerca de 20 minutos de caminhada.',
    'Perto da estação, do mercado e do parque.',
    'Condomínio fechado com área gourmet e 1 vaga.',
    'São 80 m² de área total e 62,5 m² de área útil.',
    'Aluguel de R$ 1.480.000 por mês.',
  ])('%s', (descricao) => expect(achados(descricao)).toEqual([]));

  it('nome próprio com número por extenso não vira número', () => {
    const perto = { categoria: 'escola' as const, nome: 'Escola Sete Lagoas', distanciaM: 500 };
    const texto = {
      titulo: 'Casa no Jardim Três Marias',
      descricao: 'A 500 m em linha reta da Escola Sete Lagoas. Varanda ao lado da sala.',
    };
    const imovel = { bairro: 'Jardim Três Marias' };
    expect(checarTextoDeIa(texto, { imovel, entorno: [{ ...perto, minutosAPe: 8 }] })).toEqual([]);
  });

  it('bairro com nome de lugar não conta como lugar; "do centro" não é o bairro Centro', () => {
    const texto = { titulo: 'Casa no Parque das Nações', descricao: 'Perto do centro.' };
    const imovel = { bairro: 'Parque das Nações' };
    expect(checarTextoDeIa(texto, { imovel })).toHaveLength(1);
    const noCentro = { titulo: 'Casa no bairro Centro', descricao: 'Fica perto do Centro.' };
    expect(checarTextoDeIa(noCentro, { imovel: { bairro: 'Centro' } })).toEqual([]);
  });
});

describe('número que não está nos dados', () => {
  it.each([
    'São 3 quartos.',
    'São três quartos amplos.',
    'Com 2 suítes.',
    'Duas vagas de garagem.',
    'Área útil de 80 m².',
    'São 65 m² bem divididos.',
    'Por R$ 1.400.000.',
    'Condomínio de R$ 1.200.',
    'IPTU de R$ 100 por mês.',
    'Sai a R$ 23.680/m².',
    'No oitavo andar.',
    'Construído em 2020.',
    'Imóvel 100% reformado.',
    'Entrega em 30 dias.',
    'Ligue 11 98888-7777.',
    'Academia 24h.',
  ])('%s', (descricao) => {
    expect(achados(descricao).some((a) => a.startsWith('numero'))).toBe(true);
  });

  it('vale também no título e quando o dado não foi informado', () => {
    expect(achados(BOM, 'Apartamento de 4 quartos')).toHaveLength(1);
    const texto = { titulo: 'Terreno em Santo André', descricao: 'Com uma vaga.' };
    expect(checarTextoDeIa(texto, { imovel: { vagas: null } })).toMatchObject([
      { regra: 'numero', campo: 'descricao' },
    ]);
  });
});

describe('distâncias iguais às calculadas', () => {
  it.each([
    ['Estação a 420 m.', 'sem "linha reta"'],
    ['Estação a 300 m em linha reta.', 'diferente da calculada'],
    ['Mercado a 420 m em linha reta.', 'diferente da calculada'],
    ['A quinhentos metros em linha reta da estação.', 'diferente da calculada'],
    ['Escola a 420 m em linha reta.', 'não está no entorno'],
    ['A 420 m em linha reta do centro.', 'não está no entorno'],
    ['Estação a 3 min a pé.', 'tempo diferente'],
    ['Estação a 7 minutos de carro.', 'não é a pé'],
    ['Estação a 7 minutos.', 'sem dizer que é a pé'],
    ['Perto de escolas.', 'não está no entorno'],
    ['Próximo ao shopping.', 'não está no entorno'],
    ['Ao lado do parque.', 'não foi calculada'],
    ['A poucos minutos de tudo.', 'não foi calculada'],
  ])('%s', (descricao, motivo) => {
    const lista = checarTextoDeIa({ titulo: 'Apartamento em Santo André', descricao }, fatos);
    expect(lista.map((a) => `${a.regra} ${a.mensagem}`).join(';')).toContain(motivo);
    expect(lista.every((a) => a.regra === 'distancia')).toBe(true);
  });

  it('sem entorno, nenhuma distância é aceita', () => {
    const texto = { titulo: 'Casa em Santo André', descricao: 'Mercado a 200 m em linha reta.' };
    expect(checarTextoDeIa(texto, { imovel: {} })).toHaveLength(1);
  });
});

describe('superlativos', () => {
  it.each([
    'O melhor do bairro.',
    'Oportunidade única.',
    'Imperdível!',
    'Um apartamento lindíssimo.',
    'O mais completo da região.',
    'A maior varanda.',
    'Casa dos sonhos.',
    'Valorização garantida.',
    'Localização perfeita.',
  ])('%s', (descricao) => expect(achados(descricao)[0]).toMatch(/^superlativo/));

  it('palavra comum não é superlativo', () => {
    expect(achados('A maior parte dos cômodos tem boa luz para o dia a dia.')).toEqual([]);
  });
});

describe('limites', () => {
  it('título de 10 a 100 e descrição de 1 a 600 caracteres', () => {
    expect(achados('d'.repeat(600), 't'.repeat(100))).toEqual([]);
    expect(achados('d'.repeat(601), 't'.repeat(101))).toEqual([
      'limite: 101 caracteres',
      'limite: 601 caracteres',
    ]);
    expect(achados('  ', 'Casa')).toHaveLength(2);
  });
});

describe('fotos', () => {
  const esperadas: FotoEsperada[] = [
    { photoId: 'a', comodo: 'cozinha', flags: [] },
    { photoId: 'b', comodo: 'sala', aceitos: ['escritorio'], flags: [] },
    { photoId: 'c', comodo: 'quarto', flags: ['escura'] },
  ];
  const saida: AiPhotosResult = {
    fotos: [
      { photoId: 'a', comodo: 'cozinha', qualidadeFlags: [] },
      { photoId: 'b', comodo: 'escritorio', qualidadeFlags: ['torta'] },
      { photoId: 'c', comodo: 'sala', qualidadeFlags: ['escura'] },
    ],
    ordemSugerida: ['b', 'a', 'c'],
    capaSugerida: 'b',
    faltamFotos: 2,
  };

  it('conta cômodos e sinalizações', () => {
    expect(avaliarFotos(saida, esperadas)).toEqual({
      fotos: 3,
      comodosCertos: 2,
      flagsEsperadas: 1,
      flagsAchadas: 1,
      flagsAMais: 1,
      problemas: [],
    });
  });

  it('cobra ordem, capa, aviso de poucas fotos e todas classificadas', () => {
    const ruim = { fotos: [], ordemSugerida: ['a'], capaSugerida: 'c', faltamFotos: 0 };
    expect(avaliarFotos(ruim, esperadas).problemas).toHaveLength(7);
  });
});
