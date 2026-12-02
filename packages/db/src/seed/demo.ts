// A vitrine de demonstração "Marina Toledo Imóveis (Exemplo)", montada a partir dos stubs do
// E02-06: mesmos ids e slugs, para a troca do stub pelo banco não mudar nenhuma URL.
import {
  DEMO_NOW,
  DEMO_ORG_ID,
  DEMO_USER_ID,
  demoLeadEvents,
  demoLeads,
  demoListings,
  demoOrgPrivate,
  demoPrivateListings,
  demoUser,
  demoVisits,
} from '@imobiliary/shared/stubs';
import type { FixtureOrg } from '../fixtures/types';

const DAY = 86_400_000;

export interface DemoPhotoFile {
  r2Key: string;
  /** Nome em `prototype/fotos`. */
  arquivo: string;
}

/**
 * `agora` desloca as datas dos stubs: assim o vendido segue na janela de 30 dias da vitrine e a
 * visita pedida continua no futuro.
 */
export function demoFixture(agora: Date) {
  const offset = agora.getTime() - Date.parse(DEMO_NOW);
  const shift = (value: string) => new Date(Date.parse(value) + offset);
  const shifted = (value: string | null) => value && shift(value).toISOString();
  const shiftDay = (day: string) =>
    new Date(Date.parse(day) + Math.round(offset / DAY) * DAY).toISOString().slice(0, 10);

  const files: DemoPhotoFile[] = [];
  const photos: FixtureOrg['photos'] = demoListings.flatMap((listing) =>
    listing.fotos.map((photo, ordem) => {
      const r2Key = `demo/${listing.id}/${photo.id}`;
      files.push({ r2Key, arquivo: photo.urls.w1600.split('/').at(-1)! });
      return {
        id: photo.id,
        listingId: listing.id,
        r2Key,
        ordem,
        capa: ordem === 0,
        largura: photo.largura,
        altura: photo.altura,
        bytes: null,
        tipoMime: 'image/jpeg' as const,
      };
    }),
  );

  const created = (leadId: string) => shift(demoLeadEvents(leadId)[0]!.criadoEm);
  const org: FixtureOrg = {
    organization: {
      id: DEMO_ORG_ID,
      tipo: demoOrgPrivate.tipo,
      nome: demoOrgPrivate.nome,
      nomeVitrine: demoOrgPrivate.nomeVitrine,
      slug: demoOrgPrivate.slug,
      creci: demoOrgPrivate.creci,
      creciValidadoEm: shift(demoOrgPrivate.creciValidadoEm!),
      statusConta: demoOrgPrivate.statusConta,
      testeTerminaEm: new Date(agora.getTime() + 14 * DAY),
    },
    users: [
      {
        id: DEMO_USER_ID,
        nome: demoUser.nome,
        // `.test` é reservado: nenhum e-mail sai daqui por engano.
        email: 'marina.toledo@exemplo.test',
        telefone: demoUser.telefone!,
        creci: demoUser.creci!,
        bio: demoUser.bio ?? undefined,
        bairrosAtendidos: [...demoUser.bairrosAtendidos],
      },
    ],
    memberships: [{ id: 'membership-demo', userId: DEMO_USER_ID, papel: 'owner' }],
    listings: demoPrivateListings.map((listing) => ({
      ...listing,
      publicadoEm: shifted(listing.publicadoEm),
      confirmadoEm: shifted(listing.confirmadoEm),
      vendidoEm: shifted(listing.vendidoEm),
      criadoEm: shift(listing.criadoEm).toISOString(),
      atualizadoEm: shift(listing.atualizadoEm).toISOString(),
    })),
    photos,
    leads: demoLeads.map((lead) => ({
      id: lead.id,
      listingId: lead.listingId,
      nome: lead.nome,
      telefone: lead.telefone,
      email: lead.email,
      origem: lead.origem,
      status: lead.status,
      atribuidoA: DEMO_USER_ID,
      consentimentoTextoVersao: lead.consentimentoTextoVersao,
      utm: { ...(lead.utm as Record<string, string>) },
      criadoEm: shift(lead.criadoEm),
    })),
    leadEvents: [
      ...demoLeads.map((lead) => ({
        leadId: lead.id,
        tipo: 'criacao' as const,
        criadoEm: created(lead.id),
      })),
      { leadId: 'lead-2', tipo: 'visita', criadoEm: created('lead-2') },
      { leadId: 'lead-3', tipo: 'desbloqueio', criadoEm: created('lead-3') },
    ],
    visits: demoVisits.map((visit) => ({
      id: visit.id,
      leadId: visit.leadId,
      listingId: visit.listingId,
      data: shiftDay(visit.data),
      periodo: visit.periodo,
      status: visit.status,
    })),
  };

  /** O lead de origem "localização" já liberou o ponto exato do imóvel (RF-53). */
  const unlocks = demoLeads
    .filter((lead) => lead.origem === 'localizacao')
    .map((lead) => ({
      id: `unlock-${lead.id}`,
      orgId: DEMO_ORG_ID,
      leadId: lead.id,
      listingId: lead.listingId,
      sessaoHash: `sessao-ficticia-${lead.id}`,
      liberadoEm: created(lead.id),
    }));
  const consents = demoLeads
    .filter((lead) => lead.consentimentoTextoVersao !== null)
    .map((lead) => ({
      id: `consent-${lead.id}`,
      orgId: DEMO_ORG_ID,
      titularTipo: 'lead' as const,
      titularId: lead.id,
      finalidade: 'contato' as const,
      textoVersao: lead.consentimentoTextoVersao!,
      concedidoEm: created(lead.id),
    }));

  return { org, files, unlocks, consents };
}
