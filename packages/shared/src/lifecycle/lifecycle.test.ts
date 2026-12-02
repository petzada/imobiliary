import { describe, expect, it } from 'vitest';

import { HTTP_ENDPOINTS } from '../contracts';
import { assinarDisponibilidade, caminhoDoLink, lerDisponibilidade } from './link';
import { diasAntes, diasNaLixeira, estaNaVitrine, precisaConfirmar, ultimaNoticia } from './prazos';

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras';
const AGORA = new Date('2026-12-02T12:00:00Z');
const haDias = (dias: number) => diasAntes(AGORA, dias);
const destino = { orgId: 'org-1', listingId: 'imovel-1', userId: 'pessoa-1' };

describe('link de um clique', () => {
  it('assina, cabe no contrato e volta com os mesmos dados', async () => {
    const token = await assinarDisponibilidade(SEGREDO, destino, haDias(1));
    expect(HTTP_ENDPOINTS.listingAvailable.params.safeParse({ tokenAssinado: token }).success).toBe(
      true,
    );
    expect(caminhoDoLink(token)).toBe(`/api/v1/listings/available/${token}`);
    expect(await lerDisponibilidade(SEGREDO, token, AGORA)).toEqual({
      ok: true,
      link: { ...destino, emitidoEm: haDias(1) },
    });
  });

  it('com os maiores ids do contrato ainda cabe na URL', async () => {
    const id = 'x'.repeat(64);
    const token = await assinarDisponibilidade(
      SEGREDO,
      { orgId: id, listingId: id, userId: id },
      AGORA,
    );
    expect(token.length).toBeLessThanOrEqual(512);
  });

  it('vence em 30 dias', async () => {
    const token = await assinarDisponibilidade(SEGREDO, destino, haDias(30));
    expect(await lerDisponibilidade(SEGREDO, token, AGORA)).toEqual({
      ok: false,
      motivo: 'expirado',
    });
    expect((await lerDisponibilidade(SEGREDO, token, haDias(1))).ok).toBe(true);
  });

  it('recusa adulteração, outro segredo e lixo', async () => {
    const token = await assinarDisponibilidade(SEGREDO, destino, AGORA);
    const [, assinatura] = token.split('.');
    const outro = await assinarDisponibilidade(SEGREDO, { ...destino, listingId: 'outro' }, AGORA);
    for (const falso of [
      `${outro.split('.')[0]}.${assinatura}`,
      await assinarDisponibilidade(`${SEGREDO}-outro`, destino, AGORA),
      `${token}.a`,
      'token-de-demonstracao',
      '%%%.%%%',
      '',
    ]) {
      expect(await lerDisponibilidade(SEGREDO, falso, AGORA), falso).toEqual({
        ok: false,
        motivo: 'invalido',
      });
    }
  });

  it('sem segredo forte não assina nem confere', async () => {
    await expect(assinarDisponibilidade('curto', destino, AGORA)).rejects.toThrow('LINK_SECRET');
    await expect(lerDisponibilidade(undefined, 'a.b', AGORA)).rejects.toThrow('LINK_SECRET');
  });
});

describe('prazos', () => {
  it('conta da notícia mais recente', () => {
    const datas = { publicadoEm: haDias(90), confirmadoEm: haDias(10), atualizadoEm: haDias(70) };
    expect(ultimaNoticia(datas)).toEqual(haDias(10));
    expect(precisaConfirmar({ ...datas, status: 'publicado' }, AGORA)).toBe(false);
  });

  it('pede confirmação aos 60 dias, só de anúncio no ar', () => {
    const parado = (dias: number) => ({ atualizadoEm: haDias(dias).toISOString() });
    expect(precisaConfirmar({ ...parado(59), status: 'publicado' }, AGORA)).toBe(false);
    expect(precisaConfirmar({ ...parado(60), status: 'reservado' }, AGORA)).toBe(true);
    expect(precisaConfirmar({ ...parado(200), status: 'pausado' }, AGORA)).toBe(false);
  });

  it('conta os dias que faltam na lixeira', () => {
    expect(diasNaLixeira(AGORA, AGORA)).toBe(30);
    expect(diasNaLixeira(haDias(29.5), AGORA)).toBe(1);
    expect(diasNaLixeira(haDias(31), AGORA)).toBe(0);
  });

  it('vendido fica 30 dias na vitrine', () => {
    expect(estaNaVitrine({ status: 'vendido', vendidoEm: haDias(29) }, AGORA)).toBe(true);
    expect(estaNaVitrine({ status: 'alugado', vendidoEm: haDias(30) }, AGORA)).toBe(false);
    expect(estaNaVitrine({ status: 'publicado', excluidoEm: haDias(1) }, AGORA)).toBe(false);
    expect(estaNaVitrine({ status: 'pausado' }, AGORA)).toBe(false);
  });
});
