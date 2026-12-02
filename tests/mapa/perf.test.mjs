import { describe, expect, it } from 'vitest';
import { julgar, planejar, testarMapa } from './perf.mjs';

const rotas = [
  { caminho: '/', tipo: 'site' },
  { caminho: '/vitrine', tipo: 'vitrine' },
  { caminho: '/imovel/1', tipo: 'ficha' },
  { caminho: '/painel', tipo: 'painel' },
];
const avaliacao = (situacoes) => ({
  perfis: {
    notebook: {
      resultado: 'ok',
      avaliacao: Object.entries(situacoes).map(([metrica, situacao]) => ({
        metrica,
        situacao,
        valor: 1,
        meta: '<= 2',
      })),
    },
  },
});

async function rodar(marcadas, relatorio, lista = rotas) {
  const linhas = [];
  const medidas = [];
  const situacao = await testarMapa('http://app.invalid', lista, {
    env: {},
    log: (l) => linhas.push(l),
    detectarEm: async () => new Set(marcadas),
    medirCom: async (url, opcoes) => {
      medidas.push([url, opcoes.ficha]);
      return { relatorio, arquivo: 'x.json' };
    },
  });
  return { situacao, linhas: linhas.join('\n'), medidas };
}

describe('teste de performance do mapa', () => {
  it('sem mapa, avisa que nada foi medido e não chama o laboratório', async () => {
    const r = await rodar([], null);
    expect(r.situacao).toBe('não medido');
    expect(r.linhas).toContain('MAPA NÃO MEDIDO');
    expect(r.medidas).toEqual([]);
  });

  it('mede a vitrine com mapa, levando a ficha junto', async () => {
    const r = await rodar(['/vitrine'], avaliacao({ interativoMs: 'ok', fpsMedio: 'ok' }));
    expect(r.situacao).toBe('ok');
    expect(r.medidas).toEqual([['http://app.invalid/vitrine', '/imovel/1']]);
  });

  it('falha quando a rota declarada com mapa não expõe a marca', async () => {
    const r = await rodar([], null, [{ caminho: '/vitrine', tipo: 'vitrine', mapa: true }]);
    expect(r.situacao).toBe('FALHOU');
  });

  it('reprova meta estourada, GPU por software e métrica obrigatória sem dado', () => {
    expect(julgar(avaliacao({ fpsMedio: 'falhou' })).falhas).toHaveLength(1);
    expect(julgar(avaliacao({ interativoMs: 'sem dado' })).falhas).toHaveLength(1);
    expect(julgar(avaliacao({ imersaoMs: 'sem dado' }))).toMatchObject({ falhas: [] });
    expect(julgar(avaliacao({ imersaoMs: 'sem dado' })).avisos).toHaveLength(1);
    const software = { perfis: { notebook: { resultado: 'invalido', avaliacao: [] } } };
    expect(julgar(software).falhas[0]).toContain('inválida');
  });

  it('sem vitrine marcada, mede a própria ficha', () => {
    expect(planejar(rotas, new Set(['/imovel/1'])).alvos).toEqual(['/imovel/1']);
  });
});
