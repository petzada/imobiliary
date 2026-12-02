// Stubs das server functions, sem framework. Nada é persistido: escritas devolvem o resultado
// esperado e a leitura seguinte volta aos dados de demonstração.
import {
  AI_ORG_MONTHLY_CAP_USD,
  AI_TEXTS_PER_SEAT_MONTH,
  ApiException,
  type BillingCycle,
  type Checkout,
  checkPublish,
  type Domain,
  type ExportJob,
  type FeedExport,
  type FnInput,
  type FnOutput,
  type FnParsed,
  type ImportJob,
  type ListingDetail,
  type ListingPrivate,
  type ListingSummary,
  type MunicipalityCoverage,
  type PaymentMethod,
  parseInput,
  PLAN_PRICE_BRL,
  SERVER_FUNCTIONS,
  type ServerFnName,
  type SupportGrant,
} from '../contracts';
import {
  DEMO_ORG_ID,
  DEMO_USER_ID,
  demoLeadEvents,
  demoLeads,
  demoOrgPrivate,
  demoPanelPhotos,
  demoPrivacyRequests,
  demoPrivateListings,
  demoUser,
  demoVisits,
} from './demo/private';
import { DEMO_HOST, DEMO_NOW, DEMO_PHONE, demoListings } from './demo/public';

const ok = { ok: true } as const;
const LATER = '2026-12-16T12:00:00-03:00';
const origin = `https://${DEMO_HOST}`;
const upload = {
  metodo: 'PUT' as const,
  url: '/demo/envio',
  headers: {},
  expiraEm: LATER,
};

function byId<T extends { id: string }>(list: readonly T[], id: string): T {
  const found = list.find((item) => item.id === id);
  if (!found) throw new ApiException('nao_encontrado');
  return found;
}

const page = <T>(
  items: readonly T[],
  { pagina, porPagina }: Record<'pagina' | 'porPagina', number>,
) => ({
  itens: items.slice((pagina - 1) * porPagina, pagina * porPagina),
  total: items.length,
  pagina,
  porPagina,
});

const csv = (nomeArquivo: string, rows: (string | null)[][]) => ({
  nomeArquivo,
  conteudo: `\uFEFF${rows.map((row) => row.map((cell) => `"${(cell ?? '').replaceAll('"', '""')}"`).join(';')).join('\r\n')}`,
});

const stats = { fichas30d: 42, contatos30d: 7, leads30d: 1 };

const DRAFT_ID = 'rascunho-demo';
const draft = (): ListingPrivate => {
  const base = demoPrivateListings[0] as ListingPrivate;
  const empty = Object.fromEntries(
    ['finalidade', 'tipo', 'titulo', 'descricao', 'preco', 'condominio', 'iptuAnual', 'areaUtil']
      .concat(['areaTotal', 'quartos', 'suites', 'banheiros', 'vagas', 'ano', 'aceitaPet'])
      .concat(['mobiliado', 'tourUrl', 'cep', 'rua', 'numero', 'complemento', 'bairro', 'cidade'])
      .concat(['codigoIbge', 'geom', 'buildingRef', 'andar', 'pavimentos', 'geomPublica'])
      .concat(['publicadoEm', 'confirmadoEm', 'vendidoEm'])
      .map((field) => [field, null]),
  );
  return {
    ...base,
    ...empty,
    id: DRAFT_ID,
    codigo: 'MTNOVO',
    slug: 'rascunho-demo',
    status: 'rascunho',
    caracteristicas: [],
    nivelLocalizacao: 'aproximada',
    criadoEm: DEMO_NOW,
    atualizadoEm: DEMO_NOW,
  };
};

const privateListing = (id: string) => (id === DRAFT_ID ? draft() : byId(demoPrivateListings, id));

function detail(listing: ListingPrivate): ListingDetail {
  const fotos = demoPanelPhotos(listing.id);
  const visible = !['rascunho', 'pausado'].includes(listing.status);
  return {
    listing,
    fotos,
    responsavel: { id: DEMO_USER_ID, nome: demoUser.nome },
    publicacao: checkPublish(listing, fotos.length),
    podeEditar: true,
    estatisticas: stats,
    urlPublica: visible ? `${origin}/${listing.slug}-${listing.codigo}` : null,
  };
}

function summary(listing: ListingPrivate): ListingSummary {
  const fotos = demoPanelPhotos(listing.id);
  const { id, codigo, slug, status, finalidade, tipo, titulo, preco, bairro, cidade } = listing;
  return {
    ...{ id, codigo, slug, status, finalidade, tipo, titulo, preco, bairro, cidade },
    ...stats,
    capaUrl: fotos[0]?.urls?.w320 ?? null,
    responsavelId: listing.responsavelId,
    precisaLocalizacao: listing.geom === null,
    fotosProntas: fotos.length,
    publicadoEm: listing.publicadoEm,
    atualizadoEm: listing.atualizadoEm,
    excluidoEm: listing.excluidoEm,
  };
}

const photoList = (listingId: string) => ({ fotos: demoPanelPhotos(privateListing(listingId).id) });

const aiJob = (listingId: string) => ({
  jobId: `ia-${listingId}`,
  listingId,
  status: 'concluido' as const,
  erro: null,
  criadoEm: DEMO_NOW,
});

const event = (leadId: string, nota: string) => ({
  leadId,
  tipo: 'nota' as const,
  autorId: DEMO_USER_ID,
  nota,
  criadoEm: DEMO_NOW,
});

const invitation = {
  id: 'convite-1',
  email: 'corretor@exemplo.com.br',
  papel: 'corretor' as const,
  status: 'pending' as const,
  expiraEm: '2026-12-09T12:00:00-03:00',
};

const importJob: ImportJob = {
  id: 'importacao-1',
  origem: 'xml',
  status: 'concluido',
  total: 2,
  importados: 1,
  comAviso: 0,
  comErro: 1,
  criadoEm: DEMO_NOW,
  concluidoEm: DEMO_NOW,
};
const exportJob: ExportJob = {
  id: 'exportacao-1',
  tipo: 'completa',
  status: 'pendente',
  arquivoUrl: null,
  expiraEm: null,
  criadoEm: DEMO_NOW,
};
const feed = (token: string): FeedExport => ({
  token,
  url: `${origin}/api/v1/feeds/vrsync/${token}.xml`,
  ultimaGeracao: DEMO_NOW,
  foraDoFeed: [{ listingId: 'a3', motivo: 'Os portais exigem 5 fotos ou mais' }],
});

const checkout = (formaPagamento: PaymentMethod, ciclo: BillingCycle): Checkout => ({
  assinatura: {
    plano: 'corretor',
    ciclo,
    assentos: 1,
    status: 'pendente',
    valor: PLAN_PRICE_BRL.corretor * (ciclo === 'anual' ? 10 : 1),
    formaPagamento,
    proximoVencimento: '2026-12-16',
  },
  pagamentoUrl: formaPagamento === 'pix' ? null : 'https://sandbox.example.com/pagamento',
  pixCopiaECola: formaPagamento === 'pix' ? 'pix-de-demonstracao' : null,
});

const domain = (host: string): Domain => ({
  id: 'dominio-1',
  host,
  status: 'pendente',
  motivoErro: null,
  instrucoes: [{ tipo: 'CNAME', nome: host, valor: 'vitrines.imobiliary.com.br' }],
  verificadoEm: null,
});

const profile = () => ({ usuario: demoUser, avatarUrl: null });
const orgDetail = () => ({
  organizacao: demoOrgPrivate,
  logoUrl: null,
  vitrineUrl: origin,
  membros: [
    {
      vinculo: {
        orgId: DEMO_ORG_ID,
        userId: DEMO_USER_ID,
        papel: 'owner' as const,
        ativo: true,
        rodizio: false,
      },
      nome: demoUser.nome,
      email: demoUser.email,
      avatarUrl: null,
    },
  ],
  convites: [],
  suporte: null,
});
const supportGrant: SupportGrant = {
  concedidoEm: DEMO_NOW,
  expiraEm: '2026-12-03T12:00:00-03:00',
  revogadoEm: null,
};

const coverage: MunicipalityCoverage = {
  codigoIbge: '3547809',
  nome: 'Santo André',
  uf: 'SP',
  status: 'publicado',
  versao: 'demo',
  publicadoEm: DEMO_NOW,
  imoveisAguardando: 0,
};

const defined = <T extends object>(patch: T) =>
  Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));

type Handlers = { [K in ServerFnName]: (input: FnParsed<K>) => FnOutput<K> };

export const serverFnStubs: Handlers = {
  'listings.list': (input) => {
    const found = demoPrivateListings.filter(
      (item) =>
        !input.lixeira &&
        (!input.status?.length || input.status.includes(item.status)) &&
        (!input.finalidade || item.finalidade === input.finalidade) &&
        (!input.cidade || item.cidade === input.cidade) &&
        (!input.responsavelId || item.responsavelId === input.responsavelId) &&
        (!input.busca || item.titulo?.toLowerCase().includes(input.busca.toLowerCase())) &&
        (input.precisaLocalizacao === undefined ||
          input.precisaLocalizacao === (item.geom === null)),
    );
    return {
      ...page(found.map(summary), input),
      resumo: { ...stats, vitrine30d: 310, leadsNovos: 1, aRevisar: 0 },
    };
  },
  'listings.get': ({ listingId }) => detail(privateListing(listingId)),
  'listings.createDraft': () => detail(draft()),
  'listings.updateStep': (input) => {
    const listing = privateListing(input.listingId);
    if (input.etapa !== 'fotos') {
      return detail({ ...listing, ...defined(input.dados), atualizadoEm: DEMO_NOW });
    }
    const result = detail(listing);
    const captions = new Map(input.dados.legendas.map((item) => [item.photoId, item.comodo]));
    result.fotos = result.fotos.map((photo) => ({
      ...photo,
      comodoEditado: captions.get(photo.id) ?? photo.comodoEditado,
    }));
    return result;
  },
  'listings.publish': ({ listingId }) => {
    const listing = privateListing(listingId);
    const check = detail(listing).publicacao;
    if (!check.ok) throw new ApiException('publicacao_invalida', undefined, check.erros);
    return detail({ ...listing, status: 'publicado', publicadoEm: DEMO_NOW });
  },
  'listings.setStatus': ({ listingIds, status }) => ({
    itens: listingIds.map((id) => summary({ ...privateListing(id), status })),
  }),
  'listings.duplicate': ({ listingId }) =>
    detail({ ...privateListing(listingId), id: DRAFT_ID, codigo: 'MTNOVO', status: 'rascunho' }),
  'listings.trash': ({ listingIds }) => (listingIds.forEach(privateListing), ok),
  'listings.restore': ({ listingIds }) => (listingIds.forEach(privateListing), ok),
  'listings.confirmAvailable': ({ listingId }) => (
    privateListing(listingId),
    { confirmadoEm: DEMO_NOW }
  ),

  'photos.createUploadUrl': ({ listingId, arquivo, retomar }) => ({
    photoId: retomar?.photoId ?? `${privateListing(listingId).id}-foto-nova`,
    uploadId: retomar?.uploadId ?? 'envio-demo',
    tamanhoParte: arquivo.bytes,
    partes: [{ numero: 1, url: upload.url }],
    expiraEm: LATER,
  }),
  'photos.completeUpload': ({ listingId, photoId }) => ({
    id: photoId,
    listingId: privateListing(listingId).id,
    r2Key: `demo/${listingId}/${photoId}`,
    ordem: demoPanelPhotos(listingId).length,
    capa: false,
    largura: null,
    altura: null,
    phash: null,
    comodoIa: null,
    comodoEditado: null,
    qualidadeFlags: [],
    status: 'processando',
    urls: null,
  }),
  'photos.reorder': ({ listingId, photoIds }) => {
    const photos = demoPanelPhotos(listingId);
    return { fotos: photoIds.map((id, ordem) => ({ ...byId(photos, id), ordem })) };
  },
  'photos.setCover': ({ listingId, photoId }) => {
    const photos = demoPanelPhotos(listingId);
    byId(photos, photoId);
    return { fotos: photos.map((photo) => ({ ...photo, capa: photo.id === photoId })) };
  },
  'photos.remove': ({ listingId, photoId }) => ({
    fotos: photoList(listingId).fotos.filter((photo) => photo.id !== photoId),
  }),

  'ai.generateText': ({ listingId }) => {
    const listing = byId(demoListings, listingId);
    return {
      ...aiJob(listingId),
      tipo: 'texto',
      resultado: { titulo: listing.titulo, descricao: listing.descricao ?? '', avisos: [] },
    };
  },
  'ai.analyzePhotos': ({ listingId }) => {
    const photos = demoPanelPhotos(byId(demoListings, listingId).id);
    return {
      ...aiJob(listingId),
      tipo: 'fotos',
      resultado: {
        fotos: photos.map((photo) => ({ photoId: photo.id, comodo: 'outro', qualidadeFlags: [] })),
        ordemSugerida: photos.map((photo) => photo.id),
        capaSugerida: photos[0]?.id ?? null,
        faltamFotos: Math.max(0, 5 - photos.length),
      },
    };
  },
  'ai.usage': () => ({
    textos: { usados: 3, limite: AI_TEXTS_PER_SEAT_MONTH },
    custoUsd: { usado: 0.12, teto: AI_ORG_MONTHLY_CAP_USD },
    alerta: false,
    trabalhos: [],
  }),

  'leads.list': (input) =>
    page(
      demoLeads.filter(
        (lead) =>
          (!input.status || lead.status === input.status) &&
          (!input.origem || lead.origem === input.origem) &&
          (!input.listingId || lead.listingId === input.listingId) &&
          (!input.atribuidoA || lead.atribuidoA === input.atribuidoA),
      ),
      input,
    ),
  'leads.get': ({ leadId }) => ({
    lead: byId(demoLeads, leadId),
    eventos: demoLeadEvents(leadId),
    visitas: demoVisits.filter((visit) => visit.leadId === leadId),
  }),
  'leads.setStatus': ({ leadId, status }) => ({ ...byId(demoLeads, leadId), status }),
  'leads.addNote': ({ leadId, nota }) => event(byId(demoLeads, leadId).id, nota),
  'leads.exportCsv': () =>
    csv('leads.csv', [
      ['Nome', 'Telefone', 'Imóvel', 'Origem'],
      ...demoLeads.map((lead) => [lead.nome, lead.telefone, lead.imovel.titulo, lead.origem]),
    ]),

  'visits.list': (input) =>
    page(
      demoVisits.filter(
        (visit) =>
          (!input.status || visit.status === input.status) &&
          (!input.listingId || visit.listingId === input.listingId) &&
          (!input.de || visit.data >= input.de) &&
          (!input.ate || visit.data <= input.ate),
      ),
      input,
    ),
  'visits.get': ({ visitId }) => {
    const visita = byId(demoVisits, visitId);
    return { visita, eventos: demoLeadEvents(visita.leadId) };
  },
  'visits.setStatus': ({ visitId, status }) => ({ ...byId(demoVisits, visitId), status }),
  'visits.addNote': ({ visitId, nota }) => event(byId(demoVisits, visitId).leadId, nota),
  'visits.exportCsv': () =>
    csv('visitas.csv', [
      ['Data', 'Nome', 'Imóvel'],
      ...demoVisits.map((visit) => [visit.data, visit.lead.nome, visit.imovel.titulo]),
    ]),
  'visits.confirm': ({ visitId, data, horario }) => ({
    visita: { ...byId(demoVisits, visitId), data, horario, status: 'agendada' },
    linkConfirmacao: `${origin}/visitas/confirmar/demo-visita`,
    whatsappUrl: `https://wa.me/55${DEMO_PHONE}`,
  }),

  'team.invite': ({ email, papel }) => ({ ...invitation, email, papel }),
  'team.accept': () => ({
    orgId: DEMO_ORG_ID,
    userId: 'user-convidado',
    papel: 'corretor',
    ativo: true,
    rodizio: false,
  }),
  'team.remove': () => ({ imoveisReatribuidos: 0 }),
  'team.setRoutingRule': (rule) => rule,

  'imports.uploadFile': (input) => ({
    importacao:
      input.etapa === 'preparar'
        ? {
            ...importJob,
            status: 'pendente',
            total: 0,
            importados: 0,
            comErro: 0,
            concluidoEm: null,
          }
        : { ...importJob, id: input.importJobId, status: 'processando', concluidoEm: null },
    envio: input.etapa === 'preparar' ? upload : null,
  }),
  'imports.setFeedUrl': ({ url }) => ({ url, ultimaSincronizacao: null }),
  'imports.report': () => ({
    feedUrl: null,
    importacoes: [importJob],
    itens: [
      { referencia: 'EX-1', resultado: 'importado', listingId: 'a1', mensagens: [] },
      { referencia: 'EX-2', resultado: 'erro', listingId: null, mensagens: ['Preço ausente'] },
    ],
  }),
  'exports.requestFullExport': () => exportJob,
  'exports.report': () => ({ exportacoes: [exportJob] }),
  'exports.feedToken': () => feed('demo-feed-token-0001'),
  'exports.rotateFeedToken': () => feed('demo-feed-token-0002'),

  'billing.summary': () => ({
    statusConta: 'teste',
    testeTerminaEm: LATER,
    assentosAtivos: 1,
    assinatura: checkout('pix', 'mensal').assinatura,
    faturas: [
      {
        id: 'fatura-1',
        status: 'pendente',
        valor: PLAN_PRICE_BRL.corretor,
        vencimento: '2026-12-16',
        pagaEm: null,
        formaPagamento: 'pix',
        pagamentoUrl: null,
        notaFiscalUrl: null,
      },
    ],
    vitrineAte: null,
    exportacaoAte: null,
  }),
  'billing.subscribe': ({ formaPagamento, ciclo }) => checkout(formaPagamento, ciclo),
  'billing.changeMethod': ({ formaPagamento }) => checkout(formaPagamento, 'mensal'),
  'billing.switchAnnual': () => checkout('cartao', 'anual'),
  'billing.cancel': () => ({ vitrineAte: LATER, exportacaoAte: '2027-03-16T12:00:00-03:00' }),

  'domains.add': ({ host }) => domain(host),
  'domains.status': () => ({ subdominio: demoOrgPrivate.slug, dominio: null }),
  'domains.remove': () => ok,

  'profile.get': profile,
  'profile.update': ({ avatar, ...patch }) => ({
    usuario: { ...demoUser, ...defined(patch) },
    avatarUrl: null,
    envio: avatar ? upload : null,
  }),
  'org.get': orgDetail,
  'org.update': ({ logo, ...patch }) => ({
    ...orgDetail(),
    organizacao: { ...demoOrgPrivate, ...defined(patch) },
    envio: logo ? upload : null,
  }),
  'org.checkSlug': ({ slug }) => {
    const taken = slug === demoOrgPrivate.slug;
    return {
      disponivel: !taken,
      motivo: taken ? 'em_uso' : null,
      sugestao: taken ? `${slug}-2` : null,
    };
  },
  'org.grantSupportAccess': () => supportGrant,
  'org.revokeSupportAccess': () => ok,

  'geo.cep': ({ cep }) => {
    if (!cep.startsWith('09')) throw new ApiException('nao_encontrado');
    return {
      cep,
      rua: 'Rua Monte Casseros',
      bairro: 'Centro',
      cidade: 'Santo André',
      uf: 'SP',
      codigoIbge: '3547809',
      fonte: 'cache',
    };
  },
  'geo.nearestStreet': ({ ponto }) => ({
    rua: { nome: 'Rua Monte Casseros', distanciaM: 12, pontoMedio: ponto },
  }),
  'geo.buildingAt': ({ ponto }) => ({
    predio: { id: 'demo-predio', classe: 'predio', centroide: ponto },
  }),

  'notifications.subscribePush': () => ok,
  'notifications.unsubscribePush': () => ok,
  'notifications.preferences': ({ alterar }) => ({
    ...{ whatsapp: true, email: true, push: false, resumoDiario: false },
    ...defined(alterar ?? {}),
  }),

  'privacy.list': (input) =>
    page(
      demoPrivacyRequests.filter((item) => !input.status || item.status === input.status),
      input,
    ),
  'privacy.resolve': (input) => {
    const request = byId(demoPrivacyRequests, input.requestId);
    const correction = input.decisao === 'resolvido' ? input.correcao : undefined;
    if (correction && request.tipo !== 'correcao') {
      throw new ApiException('validacao', 'Correção só em pedido de correção');
    }
    const wantsData =
      input.decisao === 'resolvido' && ['acesso', 'portabilidade'].includes(request.tipo);
    return {
      pedido: {
        ...request,
        status: input.decisao,
        resolvidoEm: DEMO_NOW,
        leads: request.leads.map((lead) => ({ ...lead, ...defined(correction ?? {}) })),
      },
      arquivo: wantsData
        ? csv('titular.csv', [
            ['Nome', 'Telefone', 'Imóvel'],
            ...request.leads.map((lead) => [lead.nome, lead.telefone, lead.imovel.titulo]),
          ])
        : null,
    };
  },

  'admin.creciQueue': (input) =>
    page(
      [
        {
          orgId: 'org-fila',
          nome: 'Corretor em validação (Exemplo)',
          tipo: 'autonomo' as const,
          creci: demoOrgPrivate.creci,
          solicitadoEm: DEMO_NOW,
          atrasado: false,
          buscaUrl: 'https://www.crecisp.gov.br/',
        },
      ],
      input,
    ),
  'admin.creciDecide': ({ orgId, decisao }) => ({
    orgId,
    statusConta: decisao === 'aprovado' ? 'teste' : 'em_validacao',
  }),
  'admin.orgs': (input) => {
    const { id: orgId, nome, slug, tipo, creci, statusConta, beta } = demoOrgPrivate;
    const org = {
      ...{ orgId, nome, slug, tipo, creci, statusConta, beta },
      plano: null,
      pagamento: null,
      imoveis: demoListings.length,
      municipiosSemCobertura: 0,
      ultimoAcessoEm: DEMO_NOW,
    };
    return page(!input.orgId || input.orgId === orgId ? [org] : [], input);
  },
  'admin.enterSupport': () => {
    // A demonstração não tem `support_grant`.
    throw new ApiException('suporte_nao_autorizado');
  },
  'admin.reports': (input) => {
    const report = {
      id: 'denuncia-1',
      orgId: DEMO_ORG_ID,
      imovel: { id: 'a3', codigo: 'MTA3', titulo: byId(demoListings, 'a3').titulo },
      motivo: 'indisponivel' as const,
      detalhe: null,
      status: 'aberta' as const,
      criadoEm: DEMO_NOW,
    };
    if (input.operacao === 'listar') return page([report], input);
    const status = input.acao === 'arquivar' ? ('arquivada' as const) : ('resolvida' as const);
    return page([{ ...report, id: input.reportId, status }], { pagina: 1, porPagina: 1 });
  },
  'admin.coverage': () => ({ municipios: [coverage] }),
  'admin.reprocessCoverage': ({ codigoIbge }) => ({ ...coverage, codigoIbge, status: 'fila' }),
  'admin.whatsappStatus': () => ({ estado: 'conectado', desde: DEMO_NOW }),
  'admin.aiCosts': ({ mes }) => ({
    mes: mes ?? '2026-12',
    totalUsd: 0.12,
    organizacoes: [
      { orgId: DEMO_ORG_ID, nome: demoOrgPrivate.nome, textos: 3, custoUsd: 0.12, alerta: false },
    ],
  }),
  'admin.setBeta': (input) => input,
};

/** Valida a entrada, executa o stub e confere a saída. Lança `ApiException`. Não checa sessão. */
export function callServerFnStub<K extends ServerFnName>(name: K, input: FnInput<K>): FnOutput<K> {
  const definition = SERVER_FUNCTIONS[name];
  const handler = serverFnStubs[name] as (parsed: unknown) => unknown;
  return definition.output.parse(handler(parseInput(definition.input, input))) as FnOutput<K>;
}
