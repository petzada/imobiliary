// Tipos das telas da vitrine. Só tipos: o valor de `contracts` traria o zod para o navegador.
import type { BrokerProfilePublic, OrgPublic } from '@imobiliary/shared/contracts';

/** Quem anuncia (RF-03). `corretor`: o dono da conta autônoma; `null` na imobiliária. */
export interface VitrineHeader {
  org: OrgPublic;
  corretor: BrokerProfilePublic | null;
}
