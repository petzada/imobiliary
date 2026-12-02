import { describe, expect, it } from 'vitest';

import {
  CodigoIbge,
  ContactConsents,
  HttpUrl,
  Lead,
  Org,
  PhoneBr,
  PhotoUploadFile,
  photoRoom,
  ufFromCodigoIbge,
  Visit,
} from '../index';

describe('tipos de base', () => {
  it.each(['(11) 91234-5678', '+55 11 91234-5678', '11912345678'])('normaliza %s', (phone) => {
    expect(PhoneBr.parse(phone)).toBe('11912345678');
  });

  it('aceita fixo e o DDD 55', () => {
    expect(PhoneBr.parse('(11) 4433-2211')).toBe('1144332211');
    expect(PhoneBr.parse('(55) 99123-4567')).toBe('55991234567');
  });

  it.each(['1234', '912345678', '11 81234-56789', 'ligue 11912345678'])('recusa %s', (phone) => {
    expect(PhoneBr.safeParse(phone).success).toBe(false);
  });

  it('só aceita links http e https', () => {
    expect(HttpUrl.safeParse('https://youtu.be/abc').success).toBe(true);
    expect(HttpUrl.safeParse('javascript:alert(1)').success).toBe(false);
  });

  it('deriva a UF do código IBGE', () => {
    expect(ufFromCodigoIbge('3547809')).toBe('SP');
    expect(CodigoIbge.safeParse('9900000').success).toBe(false);
  });
});

describe('entidades', () => {
  const org = {
    id: 'org1',
    tipo: 'autonomo',
    nome: 'Marina Toledo',
    nomeVitrine: 'Marina Toledo Imóveis (Exemplo)',
    slug: 'marina-toledo',
    creci: { numero: '000000', uf: 'SP', tipo: 'F' },
    creciValidadoEm: null,
    logo: null,
    marcaDagua: false,
    regraLeads: 'responsavel',
    corretorVeCarteira: false,
    beta: false,
    planoId: null,
    statusConta: 'em_validacao',
  };

  it('o tipo do CRECI acompanha o tipo da conta', () => {
    expect(Org.safeParse(org).success).toBe(true);
    expect(Org.safeParse({ ...org, tipo: 'imobiliaria' }).success).toBe(false);
  });

  it('recusa subdomínio inválido', () => {
    for (const slug of ['ab', 'Marina', 'a--b', '-marina', 'marina.toledo']) {
      expect(Org.safeParse({ ...org, slug }).success).toBe(false);
    }
  });

  it('o lead de WhatsApp não tem nome nem telefone e descarta o ip_hash', () => {
    const lead = Lead.parse({
      id: 'l1',
      orgId: 'org1',
      listingId: 'a1',
      nome: null,
      telefone: null,
      email: null,
      origem: 'whatsapp',
      utm: { source: 'instagram' },
      consentimentoMarketing: false,
      consentimentoTextoVersao: null,
      status: 'novo',
      atribuidoA: null,
      criadoEm: '2026-12-02T10:00:00Z',
      ipHash: 'abc',
    });
    expect(lead).not.toHaveProperty('ipHash');
  });

  it('consentimento de contato é obrigatório e marketing nasce desmarcado', () => {
    expect(ContactConsents.parse({ contato: true, textoVersao: 'v1' }).marketing).toBe(false);
    expect(ContactConsents.safeParse({ contato: false, textoVersao: 'v1' }).success).toBe(false);
  });

  it('valida a visita', () => {
    const visit = {
      id: 'v1',
      leadId: 'l1',
      listingId: 'a1',
      data: '2026-12-05',
      periodo: 'manha',
      horario: '09:30',
      status: 'agendada',
    };
    expect(Visit.safeParse(visit).success).toBe(true);
    expect(Visit.safeParse({ ...visit, data: '2026-02-30' }).success).toBe(false);
    expect(Visit.safeParse({ ...visit, horario: '24:00' }).success).toBe(false);
  });

  it('limita o upload de foto a 20 MB e aos formatos aceitos (RF-43)', () => {
    const file = { nome: 'sala.heic', mimeType: 'image/heic', bytes: 20 * 1024 * 1024 };
    expect(PhotoUploadFile.safeParse(file).success).toBe(true);
    expect(PhotoUploadFile.safeParse({ ...file, bytes: file.bytes + 1 }).success).toBe(false);
    expect(PhotoUploadFile.safeParse({ ...file, mimeType: 'image/gif' }).success).toBe(false);
  });

  it('a legenda editada vence a da IA', () => {
    expect(photoRoom({ comodoIa: 'sala', comodoEditado: 'varanda' })).toBe('varanda');
    expect(photoRoom({ comodoIa: 'sala', comodoEditado: null })).toBe('sala');
  });
});
