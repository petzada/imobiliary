// Todos os dados abaixo são fictícios.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { log } from './log';
import { redact, redactText } from './redact';

afterEach(() => vi.restoreAllMocks());

describe('redactText', () => {
  it.each([
    'maria.silva+casa@exemplo.com.br',
    'joão@exemplo.com',
    'maria%40exemplo.com',
    '5511987654321@s.whatsapp.net',
  ])('remove o e-mail %s', (email) => {
    expect(redactText(`falha para ${email}.`)).toBe('falha para [email].');
  });

  it.each([
    '(11) 98765-4321',
    '11987654321',
    '11 3456-7890',
    '+55 11 98765-4321',
    '+5511987654321',
    '5511987654321',
    '(11)987654321',
    '98765-4321',
    '987654321',
    '3456-7890',
    '+1 (415) 555-0100',
  ])('remove o telefone %s', (phone) => {
    expect(redactText(`ligar: ${phone};`)).toBe('ligar: [telefone];');
  });

  it('remove telefone dentro de URL', () => {
    expect(redactText('https://wa.me/5511987654321?text=oi')).toBe(
      'https://wa.me/[telefone]?text=oi',
    );
  });

  it.each([
    '-23.663912, -46.532087',
    '-46.532087 -23.663912',
    'POINT(-46.532087 -23.663912)',
    'SRID=4326;POINT(-46.5 -23.6)',
    'lat=-23.66&lng=-46.53',
    '"coordinates":[-46.53,-23.66]',
    'latitude: -23.6',
    'ponto -23.663912',
    '-23,663912',
    '0101000020E61000005F07CE19514647C0A9A44E4013A937C0',
  ])('remove a coordenada em %s', (text) => {
    const result = redactText(text);
    expect(result).toContain('[coordenada]');
    expect(result).not.toMatch(/23[.,]6|46[.,]5|0101000020/);
  });

  it.each([
    'postgresql://usuario:senha-falsa@ep-exemplo.sa-east-1.aws.neon.tech/neondb?sslmode=require',
    'postgres://u@127.0.0.1:5432/b',
    'redis://:senha-falsa@cache:6379',
    'https://chave-falsa@o1.ingest.sentry.io/2',
  ])('remove a string de conexão %s', (url) => {
    expect(redactText(`connect ${url} falhou`)).toBe('connect [conexao] falhou');
  });

  it('remove segredos em par chave=valor e no cabeçalho', () => {
    const result = redactText('password=abc123 token: "xyz" Authorization: Bearer abcdefgh1234');
    expect(result).not.toMatch(/abc123|xyz|abcdefgh/);
  });

  it('remove os parâmetros de consulta que falhou e a linha repetida do Postgres', () => {
    const message =
      'Failed query: insert into lead values ($1, $2)\nparams: Maria Silva,rua tal\n    at run (db.js:1:2)';
    expect(redactText(message)).toBe(
      'Failed query: insert into lead values ($1, $2)\nparams: [removido]\n    at run (db.js:1:2)',
    );
    expect(redactText('Key (nome)=(Maria Silva) already exists')).toBe(
      'Key (nome)=([removido]) already exists',
    );
  });

  it.each([
    '550e8400-e29b-41d4-a716-446655440000',
    'listing-lifecycle-1764633600000',
    '9f2c4a1b8d3e47a0b6c5d4e3f2a1b0c9',
    '2026-12-02T10:20:30.123456-03:00',
    'react-dom@19.3.1 em chunk-Ab12.js:10:25',
    'R$ 1.250.000,00 em 3548708',
    'org-demo-1 tentou 3 vezes em 125 ms',
  ])('mantém o que não é sensível: %s', (text) => {
    expect(redactText(text)).toBe(text);
  });
});

describe('redact', () => {
  it('remove pelo nome do campo, em qualquer profundidade', () => {
    const result = redact({
      orgId: 'org-1',
      lead: { nome: 'Maria', userEmail: 'x', telefoneContato: 11987654321, whatsapp: 'y' },
      imovel: { lat: -23.66, lng: -46.53, ponto: [-46.532087, -23.663912] },
      env: { DATABASE_URL: 'qualquer', connectionString: 'qualquer', POSTHOG_API_KEY: 'k' },
      sessao: { token: 'abc', tokenId: 'sessao-1', emailVerificado: false },
    });
    expect(result).toEqual({
      orgId: 'org-1',
      lead: {
        nome: '[removido]',
        userEmail: '[email]',
        telefoneContato: '[telefone]',
        whatsapp: '[telefone]',
      },
      imovel: { lat: '[coordenada]', lng: '[coordenada]', ponto: '[coordenada]' },
      env: {
        DATABASE_URL: '[conexao]',
        connectionString: '[conexao]',
        POSTHOG_API_KEY: '[segredo]',
      },
      sessao: { token: '[segredo]', tokenId: 'sessao-1', emailVerificado: false },
    });
  });

  it('trata erros, ciclos e valores que não são objetos simples', () => {
    const cycle: Record<string, unknown> = { quando: new Date(0), mapa: new Map([['a', 1]]) };
    cycle.eu = cycle;
    expect(redact(cycle)).toEqual({
      quando: '1970-01-01T00:00:00.000Z',
      mapa: [['a', 1]],
      eu: '[ciclo]',
    });
    const error = new TypeError('maria@exemplo.com', { cause: new Error('11987654321') });
    const text = JSON.stringify(redact(error));
    expect(text).toContain('TypeError');
    expect(text).not.toMatch(/maria|11987654321/);
  });
});

describe('log', () => {
  it('escreve no console já sem dados sensíveis', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    log.error({ outcome: 'falha', detalhe: 'maria@exemplo.com' });
    expect(spy).toHaveBeenCalledWith({ outcome: 'falha', detalhe: '[email]' });
  });
});
