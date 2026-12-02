import { describe, expect, it } from 'vitest';

import {
  ApiException,
  type FnInput,
  HTTP_ENDPOINTS,
  type HttpName,
  ListingFeatureCollection,
  ListingPrivate,
  nearbyListFor,
  Notice,
  NOTICE_PRODUCERS,
  OrgPublic,
  queueMessage,
  QueueMessage,
  type ServerFnName,
  UnlockResponse,
  BrokerProfilePublic,
} from '../index';
import {
  callHttpStub,
  callServerFnStub,
  callWebhookStub,
  demoBrokerProfile,
  demoExactPoint,
  demoListings,
  demoNearby,
  demoOrg,
  demoPrivateListings,
  matchHttpRoute,
  type StubParts,
} from './index';

const turnstileToken = 'teste';
const consentimentos = { contato: true as const, textoVersao: 'v1' };
const contact = {
  nome: 'Ana Exemplo',
  telefone: '(11) 90000-0001',
  consentimentos,
  turnstileToken,
};

const requests = (id: string): Record<HttpName, StubParts> => ({
  vitrineListings: {},
  listing: { params: { id } },
  listingNearby: { params: { id } },
  leadWhatsapp: { body: { listingId: id, turnstileToken } },
  visitRequest: { body: { ...contact, listingId: id, dia: '2026-12-05', periodo: 'manha' } },
  unlock: { params: { listingId: id }, body: contact },
  report: { body: { listingId: id, motivo: 'indisponivel', turnstileToken } },
  privacyRequest: { body: { contato: 'ana@exemplo.com.br', tipo: 'exclusao' } },
  privacyVerify: { body: { contato: 'ana@exemplo.com.br', codigo: '000000' } },
  visitConfirm: { params: { token: 'demo-visita' } },
  listingAvailable: { params: { tokenAssinado: 'demo.assinado' } },
  event: { body: { tipo: 'listing_open', listingId: id, host: 'marina-toledo.imobiliary.com.br' } },
  vrsyncFeed: { params: { token: 'demo-feed-token' } },
  ogImage: { params: { listingId: id } },
  sitemap: {},
  robots: {},
  tile: { params: { arquivo: '3547809-base.v0', z: '14', x: '6069', y: '9291.mvt' } },
  coverageManifest: {},
});

const asText = (body: unknown) =>
  body instanceof Uint8Array ? '' : typeof body === 'string' ? body : JSON.stringify(body ?? null);

function meters(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  return Math.hypot((a.lat - b.lat) * 111_319, (a.lon - b.lon) * 101_963);
}

const hidden = demoListings.filter((item) => item.localizacao.nivel !== 'exata');

describe('stubs HTTP', () => {
  it('cada rota responde conforme o contrato', () => {
    for (const [name, parts] of Object.entries(requests('a1')) as [HttpName, StubParts][]) {
      expect(callHttpStub(name, parts).status, name).toBe(HTTP_ENDPOINTS[name].status);
    }
  });

  it('traz os 8 imóveis do protótipo e aplica os filtros da URL', () => {
    const get = (query: string) =>
      ListingFeatureCollection.parse(callHttpStub('vitrineListings', { query }).body).features;
    expect(get('')).toHaveLength(8);
    expect(get('finalidade=locacao&ordem=preco_asc').map((item) => item.id)).toEqual([
      'a3',
      'h4',
      'a4',
    ]);
    expect(OrgPublic.parse(demoOrg).exemplo).toBe(true);
    expect(BrokerProfilePublic.safeParse(demoBrokerProfile).success).toBe(true);
  });

  it('nenhuma resposta pública tem a coordenada real dos níveis rua e aproximada (RNF-20)', () => {
    expect(hidden).toHaveLength(6);
    const bodies = [JSON.stringify([demoListings, demoNearby])];
    for (const { id } of demoListings) {
      for (const [name, parts] of Object.entries(requests(id)) as [HttpName, StubParts][]) {
        // O desbloqueio é a única saída que entrega o ponto, depois do contato registrado.
        if (name !== 'unlock') bodies.push(asText(callHttpStub(name, parts).body));
      }
    }
    const published = bodies.join('\n');
    for (const item of hidden) {
      const real = demoExactPoint(item.id)!;
      const distance = meters(real, item.localizacao.ponto);
      if (item.localizacao.nivel === 'aproximada') {
        expect(distance, item.id).toBeGreaterThanOrEqual(150);
        expect(distance, item.id).toBeLessThanOrEqual(400);
      } else expect(distance, item.id).toBeGreaterThanOrEqual(60);
      expect(published).not.toContain(String(real.lat));
      expect(published).not.toContain(String(real.lon));
    }
    expect(published).not.toContain('"numero":"100"');
  });

  it('o entorno respeita o nível de cada imóvel (RF-31)', () => {
    for (const { id, localizacao } of demoListings) {
      expect(nearbyListFor(localizacao.nivel).safeParse(demoNearby[id]).success, id).toBe(true);
    }
  });

  it('o desbloqueio devolve o ponto real', () => {
    const body = UnlockResponse.parse(callHttpStub('unlock', requests('a1').unlock).body);
    expect({ lat: body.lat, lon: body.lon }).toEqual(demoExactPoint('a1'));
  });

  it('erros saem com code e message em pt-BR', () => {
    expect(callHttpStub('listing', { params: { id: 'nada' } })).toMatchObject({
      status: 404,
      body: { code: 'nao_encontrado', message: 'Não encontrado' },
    });
    // h3 está vendido: sem contato (D21).
    expect(callHttpStub('leadWhatsapp', requests('h3').leadWhatsapp).status).toBe(410);
    const invalid = callHttpStub('leadWhatsapp', { body: { listingId: 'a1', extra: 1 } });
    expect(invalid).toMatchObject({ status: 400, body: { code: 'validacao' } });
    expect(asText(invalid.body)).toMatch(/turnstileToken.*Entrada inválida|Chave inválida/);
    const visitor = { tipo: 'vitrine_view', host: 'x.imobiliary.com.br', visitorId: 'abc' };
    expect(callHttpStub('event', { body: visitor }).status).toBe(400);
  });

  it('acha a rota pelo método e caminho', () => {
    expect(matchHttpRoute('GET', '/api/v1/listings/a1')).toEqual({
      name: 'listing',
      params: { id: 'a1' },
    });
    expect(matchHttpRoute('GET', '/api/v1/listings/available/tk.assinado')?.name).toBe(
      'listingAvailable',
    );
    expect(matchHttpRoute('GET', '/api/v1/og/a1.png')?.params).toEqual({ listingId: 'a1' });
    expect(matchHttpRoute('GET', '/sitemap.xml')?.name).toBe('sitemap');
    expect(matchHttpRoute('GET', '/coverage.json')).toBeNull();
    expect(matchHttpRoute('GET', '/coverage.json', { tiles: true })?.name).toBe('coverageManifest');
    expect(matchHttpRoute('DELETE', '/api/v1/visits')).toBeNull();
  });

  it('a imagem de prévia é um PNG 1200×630', () => {
    const png = callHttpStub('ogImage', requests('a1').ogImage).body as Uint8Array;
    const view = new DataView(png.buffer);
    expect([...png.slice(1, 4)]).toEqual([80, 78, 71]);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([1200, 630]);
  });
});

const listingId = 'a1';
const photoId = 'a1-foto-1';
const point = { ponto: { lat: -23.656, lon: -46.529 } };
const page = {};

const inputs: { [K in Exclude<ServerFnName, 'admin.enterSupport'>]: FnInput<K> } = {
  'listings.list': page,
  'listings.get': { listingId },
  'listings.createDraft': {},
  'listings.updateStep': { listingId, etapa: 'dados', dados: { preco: 470000 } },
  'listings.publish': { listingId },
  'listings.setStatus': { listingIds: [listingId], status: 'pausado' },
  'listings.duplicate': { listingId },
  'listings.trash': { listingIds: [listingId] },
  'listings.restore': { listingIds: [listingId] },
  'listings.confirmAvailable': { listingId },
  'photos.createUploadUrl': {
    listingId,
    arquivo: { nome: 'sala.jpg', mimeType: 'image/jpeg', bytes: 1000 },
  },
  'photos.completeUpload': {
    listingId,
    photoId,
    uploadId: 'envio-demo',
    partes: [{ numero: 1, etag: 'abc' }],
  },
  'photos.reorder': { listingId, photoIds: ['a1-foto-2', photoId] },
  'photos.setCover': { listingId, photoId },
  'photos.remove': { listingId, photoId },
  'ai.generateText': { listingId },
  'ai.analyzePhotos': { listingId },
  'ai.usage': {},
  'leads.list': page,
  'leads.get': { leadId: 'lead-2' },
  'leads.setStatus': { leadId: 'lead-1', status: 'perdido' },
  'leads.addNote': { leadId: 'lead-1', nota: 'Ligar amanhã' },
  'leads.exportCsv': {},
  'visits.list': page,
  'visits.get': { visitId: 'visita-1' },
  'visits.setStatus': { visitId: 'visita-1', status: 'cancelada' },
  'visits.addNote': { visitId: 'visita-1', nota: 'Confirmar' },
  'visits.exportCsv': {},
  'visits.confirm': { visitId: 'visita-1', data: '2026-12-05', horario: '10:00' },
  'team.invite': { email: 'novo@exemplo.com.br', papel: 'corretor' },
  'team.accept': { token: 'convite-demo', creci: { numero: '000000', uf: 'SP', tipo: 'F' } },
  'team.remove': { userId: 'u2', novoResponsavelId: 'user-demo' },
  'team.setRoutingRule': { regra: 'responsavel', rodizioUserIds: [] },
  'imports.uploadFile': { etapa: 'preparar', nome: 'carteira.xml', formato: 'xml', bytes: 100 },
  'imports.setFeedUrl': { url: 'https://exemplo.com.br/feed.xml' },
  'imports.report': {},
  'exports.requestFullExport': {},
  'exports.report': {},
  'exports.feedToken': {},
  'exports.rotateFeedToken': {},
  'billing.summary': {},
  'billing.subscribe': { formaPagamento: 'pix' },
  'billing.changeMethod': { formaPagamento: 'boleto' },
  'billing.switchAnnual': { parcelas: 12 },
  'billing.cancel': {},
  'domains.add': { host: 'www.marinatoledo.com.br' },
  'domains.status': {},
  'domains.remove': { domainId: 'dominio-1' },
  'profile.get': {},
  'profile.update': { bio: 'Nova bio' },
  'org.get': {},
  'org.update': { nomeVitrine: 'Marina Imóveis (Exemplo)' },
  'org.checkSlug': { slug: 'marina-toledo' },
  'org.grantSupportAccess': {},
  'org.revokeSupportAccess': {},
  'geo.cep': { cep: '09015-000' },
  'geo.nearestStreet': point,
  'geo.buildingAt': point,
  'notifications.subscribePush': {
    endpoint: 'https://push.example.com/1',
    chaves: { p256dh: 'a', auth: 'b' },
  },
  'notifications.unsubscribePush': { endpoint: 'https://push.example.com/1' },
  'notifications.preferences': { alterar: { push: true } },
  'privacy.list': page,
  'privacy.resolve': { requestId: 'pedido-demo', decisao: 'resolvido' },
  'admin.creciQueue': page,
  'admin.creciDecide': { orgId: 'org-fila', decisao: 'aprovado' },
  'admin.orgs': page,
  'admin.reports': { operacao: 'listar' },
  'admin.coverage': {},
  'admin.reprocessCoverage': { codigoIbge: '3547809' },
  'admin.whatsappStatus': {},
  'admin.aiCosts': {},
  'admin.setBeta': { orgId: 'org-demo', beta: true },
};

describe('stubs das server functions', () => {
  it('cada função responde conforme o contrato', () => {
    for (const [name, input] of Object.entries(inputs)) {
      expect(() => callServerFnStub(name as ServerFnName, input as never), name).not.toThrow();
    }
    expect(() => callServerFnStub('admin.enterSupport', { orgId: 'org-demo' })).toThrow(
      'O cliente não autorizou',
    );
  });

  it('resolve pedidos do titular e enfileira a exportação completa (ADR 0003)', () => {
    const resolve = (requestId: string) =>
      callServerFnStub('privacy.resolve', { requestId, decisao: 'resolvido' });
    expect(resolve('pedido-demo').arquivo).toBeNull();
    expect(resolve('pedido-demo-2').arquivo?.nomeArquivo).toBe('titular.csv');
    const { id } = callServerFnStub('exports.requestFullExport', {});
    const meta = { id: 'msg-2', ocorridoEm: '2026-12-02T12:00:00Z' };
    expect(queueMessage('export.run', { orgId: 'org-demo', exportJobId: id }, meta).tipo).toBe(
      'export.run',
    );
  });

  it('o painel usa os registros privados válidos', () => {
    for (const listing of demoPrivateListings) {
      expect(ListingPrivate.safeParse(listing).success, listing.id).toBe(true);
    }
    expect(callServerFnStub('listings.list', { porPagina: 3 }).total).toBe(8);
  });

  it('recusa entrada com organização e publicação incompleta', () => {
    expect(() => callServerFnStub('listings.get', { listingId, orgId: 'x' } as never)).toThrow(
      ApiException,
    );
    expect(() => callServerFnStub('listings.publish', { listingId: 'rascunho-demo' })).toThrow(
      'Complete o imóvel',
    );
  });
});

describe('webhooks e filas', () => {
  const signed = { 'x-pipeline-signature': `sha256=${'0'.repeat(64)}` };
  const body = {
    status: 'publicado',
    codigoIbge: '3547809',
    execucaoId: 'run-1',
    ocorridoEm: '2026-12-02T12:00:00Z',
    versao: '2026-12',
  };

  it('aceita os três webhooks e recusa sem segredo', () => {
    const token = { 'asaas-access-token': 'segredo-de-teste' };
    const asaas = { id: 'evt_1', event: 'PAYMENT_RECEIVED', extra: true };
    expect(callWebhookStub('asaas', { headers: token, body: asaas }).status).toBe(200);
    const miau = { event: 'connection.update', instance: 'plataforma', data: { state: 'close' } };
    const secret = { 'x-webhook-secret': 'segredo-de-teste' };
    expect(callWebhookStub('whatsmiau', { headers: secret, body: miau }).status).toBe(200);
    expect(callWebhookStub('pipeline', { headers: signed, body }).status).toBe(200);
    expect(callWebhookStub('pipeline', { headers: {}, body }).status).toBe(401);
  });

  it('monta mensagens versionadas e recusa dado fora do contrato', () => {
    const meta = { id: 'msg-1', ocorridoEm: '2026-12-02T12:00:00Z' };
    const message = queueMessage('photo.ready', { orgId: 'o', listingId: 'a', photoId: 'f' }, meta);
    expect(QueueMessage.parse(message).v).toBe('v1');
    const code = { modelo: 'codigo_verificacao' as const, codigo: '123456' };
    const send = (destinatario: object) =>
      queueMessage('notify.send', { destinatario, aviso: code } as never, meta);
    expect(() => send({ tipo: 'titular', contato: 'ana@exemplo.com.br' })).not.toThrow();
    expect(() => send({ tipo: 'plataforma' })).toThrow();
    expect(Notice.options.map((option) => option.shape.modelo.value).sort()).toEqual(
      Object.keys(NOTICE_PRODUCERS).sort(),
    );
  });
});
