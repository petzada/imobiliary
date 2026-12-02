// Formato das fixtures: dados no formato dos contratos, ainda fora do banco. Gravação em `./insert`.
// Tudo é fictício; telefones e e-mails são obviamente falsos.
import type {
  AccountStatus,
  Creci,
  LeadEventType,
  LeadOrigin,
  LeadStatus,
  ListingPrivate,
  MemberRole,
  OrgType,
  PhotoMimeType,
  VisitPeriod,
  VisitStatus,
} from '@imobiliary/shared/contracts';

export interface FixtureUser {
  id: string;
  nome: string;
  email: string;
  telefone: string;
  creci: Creci;
  bio?: string;
  bairrosAtendidos?: string[];
}

export interface FixtureOrg {
  organization: {
    id: string;
    tipo: OrgType;
    nome: string;
    nomeVitrine: string;
    slug: string;
    creci: Creci;
    creciValidadoEm: Date;
    statusConta: AccountStatus;
    testeTerminaEm: Date | null;
  };
  users: FixtureUser[];
  memberships: { id: string; userId: string; papel: MemberRole }[];
  /** `geomPublica` é ignorada na gravação: quem calcula é o banco (RNF-20). */
  listings: ListingPrivate[];
  photos: {
    id: string;
    listingId: string;
    r2Key: string;
    ordem: number;
    capa: boolean;
    largura: number;
    altura: number;
    bytes: number | null;
    tipoMime: PhotoMimeType;
  }[];
  leads: {
    id: string;
    listingId: string;
    nome: string | null;
    telefone: string | null;
    email: string | null;
    origem: LeadOrigin;
    status: LeadStatus;
    atribuidoA: string;
    consentimentoTextoVersao: string | null;
    utm: Record<string, string>;
    criadoEm: Date;
  }[];
  leadEvents: { leadId: string; tipo: LeadEventType; criadoEm: Date }[];
  visits: {
    id: string;
    leadId: string;
    listingId: string;
    data: string;
    periodo: VisitPeriod;
    status: VisitStatus;
  }[];
}
