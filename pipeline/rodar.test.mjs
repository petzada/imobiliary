// E04-07: a ordem dos passos e o que cada um recebe.
import { expect, it } from 'vitest';
import { ABC, steps } from './rodar.mjs';

const base = { codes: ABC, cache: '/cache', tsx: 'tsx.mjs' };
/** Módulo do Python ou comando da CLI: o terceiro argumento nos dois casos. */
const modules = (list) => list.map(([, args]) => args[2]);

it('roda do recorte à publicação, na ordem das dependências', () => {
  const list = steps({ ...base, force: true, label: 'v0' });
  expect(modules(list)).toEqual([
    'osm.extract',
    'predios.extract',
    'relevo.build',
    'entorno.build',
    'load-geo',
    'vetor.build',
    'publicar',
  ]);
  expect(list.at(-1)[1]).toEqual(expect.arrayContaining([...ABC, '--rotulo', 'v0']));
  expect(list.at(-1)[1]).not.toContain('--force');
  expect(list[4][1].filter((arg) => arg.endsWith('-geo.json'))).toHaveLength(ABC.length);
});

it('sem banco não carrega nem sincroniza; vizinhos vão aos passos que dividem a margem', () => {
  const list = steps({ ...base, database: false, neighbors: ['3550308'], offline: true });
  expect(modules(list)).not.toContain('load-geo');
  expect(list.at(-1)[1]).toContain('--sem-banco');
  const around = list.filter(([, args]) => args.includes('--vizinhos'));
  expect(modules(around)).toEqual(['entorno.build', 'vetor.build']);
  expect(modules(steps({ ...base, publish: false })).at(-1)).toBe('vetor.build');
});
