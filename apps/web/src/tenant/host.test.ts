import { describe, expect, it } from 'vitest';
import { classifyHost, isVitrineHost } from './host';
import { hostRewrite } from './rewrite';

describe('classifyHost', () => {
  it.each([
    'imobiliary.com.br',
    'www.imobiliary.com.br',
    'IMOBILIARY.COM.BR.',
    'localhost:5173',
    '127.0.0.1:8787',
    '[::1]:8787',
    'imobiliary-web-preview.conta.workers.dev',
  ])('%s é o site de vendas', (host) => {
    expect(classifyHost(host).tipo).toBe('site');
  });

  it.each([
    ['marina-toledo.imobiliary.com.br', 'marina-toledo', 'imobiliary.com.br'],
    ['Marina-Toledo.Imobiliary.com.br.:443', 'marina-toledo', 'imobiliary.com.br'],
    ['abc.localhost:5173', 'abc', 'localhost'],
  ])('%s é o subdomínio %s', (host, slug, dominioBase) => {
    expect(classifyHost(host)).toMatchObject({ tipo: 'subdominio', slug, dominioBase });
  });

  it.each(['marinatoledo.com.br', 'www.marinatoledo.com.br', 'imobiliary.com.br.evil.com'])(
    '%s é candidato a domínio próprio',
    (host) => expect(classifyHost(host).tipo).toBe('dominio'),
  );

  it.each([
    '',
    'sozinho',
    'a.b.imobiliary.com.br',
    '-x.imobiliary.com.br',
    '.imobiliary.com.br',
    'a.com/caminho',
    'usuario@a.com',
    'a.com, b.com',
  ])('"%s" é recusado', (host) => {
    expect(classifyHost(host).tipo).toBe('invalido');
  });
});

describe('reescrita por host', () => {
  const input = (url: string) => String(hostRewrite.input?.({ url: new URL(url) }));
  const output = (url: string) => String(hostRewrite.output?.({ url: new URL(url) }));

  it('na vitrine, / é a rota /vitrine, com a busca preservada', () => {
    expect(isVitrineHost('abc.localhost')).toBe(true);
    expect(input('http://abc.localhost/?cidade=x')).toBe('http://abc.localhost/vitrine?cidade=x');
    expect(output('https://marina.com.br/vitrine?cidade=x')).toBe(
      'https://marina.com.br/?cidade=x',
    );
  });

  it('no domínio raiz e nos outros caminhos, nada muda', () => {
    expect(input('https://imobiliary.com.br/')).toBe('https://imobiliary.com.br/');
    expect(output('https://imobiliary.com.br/vitrine')).toBe('https://imobiliary.com.br/vitrine');
    expect(input('http://abc.localhost/painel')).toBe('http://abc.localhost/painel');
  });
});
